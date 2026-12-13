package main

// Equipment check-out demo, backed by PostgreSQL.
//
//	GET  /api/equipment?show=all|available|out   the equipment list
//	GET  /api/equipment/crews                    who can check things out
//	GET  /api/equipment/history                  the newest changes
//	POST /api/equipment/{id}/checkout            body: {"crew": 2}
//	POST /api/equipment/{id}/return
//	POST /api/equipment/reset                    back to the starting data
//
// Every reply includes the SQL that was run, so the page can show it. It is
// the same string that went to PostgreSQL, not a copy written for display.
//
// Anyone on the internet can press these buttons, so:
//
//   - The SQL is fixed, in the constants below. Visitors only choose which
//     one runs and supply numbers, and the numbers are sent separately from
//     the SQL ($1, $2), so they can never be read as SQL.
//   - Visitors can't type text that other visitors would see.
//   - Only the history gains rows, and it keeps just the newest 100, so the
//     database can't grow.
//   - The database user can't do anything else (see equipment.sql).
//   - The data goes back to the start every hour.
//
// The database is optional. If it's missing or down, only this demo stops
// working; the website and incoming email carry on.

import (
	"context"
	"crypto/rand"
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/lib/pq" // the PostgreSQL driver, this server's only outside package
)

const (
	equipmentPerVisitor = 120
	equipmentWindow     = 10 * time.Minute
	equipmentResetEvery = time.Hour
	equipmentDBTimeout  = 5 * time.Second
)

//go:embed equipment.sql
var equipmentSetupSQL string

const (
	sqlListAll = `SELECT e.id, e.code, e.name, e.category,
       c.name AS crew, e.checked_out_at, e.due_back,
       COALESCE(e.due_back < CURRENT_DATE, false) AS overdue
FROM   equipment e
LEFT   JOIN crews c ON c.id = e.crew_id
ORDER  BY e.id`

	sqlListAvailable = `SELECT e.id, e.code, e.name, e.category,
       c.name AS crew, e.checked_out_at, e.due_back,
       COALESCE(e.due_back < CURRENT_DATE, false) AS overdue
FROM   equipment e
LEFT   JOIN crews c ON c.id = e.crew_id
WHERE  e.crew_id IS NULL
ORDER  BY e.id`

	sqlListOut = `SELECT e.id, e.code, e.name, e.category,
       c.name AS crew, e.checked_out_at, e.due_back,
       COALESCE(e.due_back < CURRENT_DATE, false) AS overdue
FROM   equipment e
JOIN   crews c ON c.id = e.crew_id
ORDER  BY e.due_back, e.id`

	sqlCrews = `SELECT id, name
FROM   crews
ORDER  BY id`

	// PostgreSQL fills this table by itself: see save_equipment_history in
	// equipment.sql.
	sqlHistory = `SELECT h.id, e.code, e.name,
       o.name AS old_crew, n.name AS new_crew, h.changed_at
FROM   equipment_history h
JOIN   equipment e ON e.id = h.equipment_id
LEFT   JOIN crews o ON o.id = h.old_crew_id
LEFT   JOIN crews n ON n.id = h.new_crew_id
ORDER  BY h.id DESC
LIMIT  20`

	// "AND crew_id IS NULL" is what stops two people taking the same machine
	// at the same moment: PostgreSQL lets one update finish, then checks the
	// condition again for the other, which finds nothing to change.
	sqlCheckOut = `UPDATE equipment
SET    crew_id        = $1,
       checked_out_at = now(),
       due_back       = CURRENT_DATE + 3
WHERE  id = $2
  AND  crew_id IS NULL`

	sqlReturn = `UPDATE equipment
SET    crew_id        = NULL,
       checked_out_at = NULL,
       due_back       = NULL
WHERE  id = $1
  AND  crew_id IS NOT NULL`

	sqlReset = `UPDATE equipment
SET    crew_id        = start_crew_id,
       checked_out_at = now() - start_days_out * interval '1 day',
       due_back       = CURRENT_DATE + start_due_in`
)

var equipmentLists = map[string]string{
	"all":       sqlListAll,
	"available": sqlListAvailable,
	"out":       sqlListOut,
}

// historyFunctionSQL is the function and trigger that fill the history, cut
// out of equipment.sql so the website always shows the real thing.
var historyFunctionSQL = func() string {
	_, rest, _ := strings.Cut(equipmentSetupSQL, "-- website:start\n")
	part, _, _ := strings.Cut(rest, "-- website:end")
	return strings.TrimSpace(part)
}()

type equipmentItem struct {
	ID           int        `json:"id"`
	Code         string     `json:"code"`
	Name         string     `json:"name"`
	Category     string     `json:"category"`
	Crew         *string    `json:"crew"` // null when it's in the yard
	CheckedOutAt *time.Time `json:"checkedOutAt"`
	DueBack      *string    `json:"dueBack"` // like 2026-12-14
	Overdue      bool       `json:"overdue"`
}

type crew struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

// historyItem is one change: who had the machine before, and who has it now.
type historyItem struct {
	ID        int64     `json:"id"`
	Code      string    `json:"code"`
	Name      string    `json:"name"`
	OldCrew   *string   `json:"oldCrew"` // null when it was in the yard
	NewCrew   *string   `json:"newCrew"`
	ChangedAt time.Time `json:"changedAt"`
}

// ranQuery describes one query that was really run, for the page to show.
type ranQuery struct {
	SQL    string  `json:"sql"`
	Params []any   `json:"params"` // the values for $1, $2, ... in order
	Rows   int64   `json:"rows"`   // rows returned, or rows changed
	Ms     float64 `json:"ms"`
}

type equipmentReply struct {
	Query    *ranQuery       `json:"query,omitempty"`
	Items    []equipmentItem `json:"items,omitzero"` // an empty list is still sent
	Crews    []crew          `json:"crews,omitzero"`
	History  []historyItem   `json:"history,omitzero"`
	Function string          `json:"function,omitempty"` // the SQL that fills the history
	Error    string          `json:"error,omitempty"`
}

// equipmentDemo answers /api/equipment. db stays empty until the database
// has been reached and set up.
type equipmentDemo struct {
	db    atomic.Pointer[sql.DB]
	limit *rateLimiter
}

func newEquipmentDemo() *equipmentDemo {
	return &equipmentDemo{limit: newRateLimiter(equipmentPerVisitor, equipmentWindow)}
}

// run connects to the database, trying again until it works, then resets
// the demo data every hour. Start it with "go"; it ends when ctx does.
func (d *equipmentDemo) run(ctx context.Context, host, adminPassword string) {
	wait := time.Second
	for {
		db, err := setUpEquipmentDB(ctx, host, adminPassword)
		if err == nil {
			d.db.Store(db)
			slog.Info("equipment database is ready", "host", host)
			break
		}
		slog.Warn("equipment database is not ready; trying again", "err", err, "wait", wait)
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
		wait = min(wait*2, time.Minute)
	}

	tick := time.NewTicker(equipmentResetEvery)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			if _, err := d.change(ctx, sqlReset); err != nil {
				slog.Error("hourly equipment reset failed", "err", err)
			}
		}
	}
}

// setUpEquipmentDB builds the tables as the admin user, then returns a
// connection that uses the limited "equipment_app" user.
func setUpEquipmentDB(ctx context.Context, host, adminPassword string) (*sql.DB, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()

	admin, err := sql.Open("postgres", equipmentDBAddress(host, "postgres", adminPassword))
	if err != nil {
		return nil, err
	}
	defer admin.Close()
	if _, err := admin.ExecContext(ctx, equipmentSetupSQL); err != nil {
		return nil, err
	}
	// PostgreSQL doesn't accept $1 here, so the password is quoted instead.
	// It's our own random text, not something a visitor sent.
	appPassword := rand.Text()
	if _, err := admin.ExecContext(ctx, "ALTER ROLE equipment_app PASSWORD "+pq.QuoteLiteral(appPassword)); err != nil {
		return nil, err
	}

	db, err := sql.Open("postgres", equipmentDBAddress(host, "equipment_app", appPassword))
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(4)
	db.SetMaxIdleConns(2)
	db.SetConnMaxIdleTime(5 * time.Minute)
	if err := db.PingContext(ctx); err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}

// equipmentDBAddress has sslmode=disable because the database is only on
// Docker's private network, on the same machine.
func equipmentDBAddress(host, user, password string) string {
	u := url.URL{
		Scheme:   "postgres",
		User:     url.UserPassword(user, password),
		Host:     host,
		Path:     "/equipment",
		RawQuery: "sslmode=disable&connect_timeout=5",
	}
	return u.String()
}

// ---- Running queries ----

func (d *equipmentDemo) list(ctx context.Context, query string) ([]equipmentItem, *ranQuery, error) {
	started := time.Now()
	rows, err := d.db.Load().QueryContext(ctx, query)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	items := []equipmentItem{}
	for rows.Next() {
		var it equipmentItem
		var due *time.Time
		if err := rows.Scan(&it.ID, &it.Code, &it.Name, &it.Category, &it.Crew, &it.CheckedOutAt, &due, &it.Overdue); err != nil {
			return nil, nil, err
		}
		if due != nil {
			day := due.Format(time.DateOnly)
			it.DueBack = &day
		}
		items = append(items, it)
	}
	return items, ran(query, nil, int64(len(items)), started), rows.Err()
}

func (d *equipmentDemo) crews(ctx context.Context) ([]crew, *ranQuery, error) {
	started := time.Now()
	rows, err := d.db.Load().QueryContext(ctx, sqlCrews)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	crews := []crew{}
	for rows.Next() {
		var c crew
		if err := rows.Scan(&c.ID, &c.Name); err != nil {
			return nil, nil, err
		}
		crews = append(crews, c)
	}
	return crews, ran(sqlCrews, nil, int64(len(crews)), started), rows.Err()
}

func (d *equipmentDemo) history(ctx context.Context) ([]historyItem, *ranQuery, error) {
	started := time.Now()
	rows, err := d.db.Load().QueryContext(ctx, sqlHistory)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	history := []historyItem{}
	for rows.Next() {
		var h historyItem
		if err := rows.Scan(&h.ID, &h.Code, &h.Name, &h.OldCrew, &h.NewCrew, &h.ChangedAt); err != nil {
			return nil, nil, err
		}
		history = append(history, h)
	}
	return history, ran(sqlHistory, nil, int64(len(history)), started), rows.Err()
}

// change runs one of the UPDATE queries.
func (d *equipmentDemo) change(ctx context.Context, query string, params ...any) (*ranQuery, error) {
	started := time.Now()
	res, err := d.db.Load().ExecContext(ctx, query, params...)
	if err != nil {
		return nil, err
	}
	n, err := res.RowsAffected()
	return ran(query, params, n, started), err
}

func ran(query string, params []any, rows int64, started time.Time) *ranQuery {
	if params == nil {
		params = []any{} // so the JSON has [] and not null
	}
	ms := float64(time.Since(started).Microseconds()) / 1000
	return &ranQuery{SQL: query, Params: params, Rows: rows, Ms: ms}
}

// ---- Answering requests ----

// guard turns a request away if the database isn't there or the visitor is
// asking too often, and limits how long the rest may take.
func (d *equipmentDemo) guard(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if d.db.Load() == nil {
			writeJSON(w, http.StatusServiceUnavailable, equipmentReply{Error: "the equipment database isn't available right now"})
			return
		}
		if !d.limit.allow(clientIP(r)) {
			writeJSON(w, http.StatusTooManyRequests, equipmentReply{Error: "that's a lot of clicks; try again in a few minutes"})
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), equipmentDBTimeout)
		defer cancel()
		next(w, r.WithContext(ctx))
	}
}

func (d *equipmentDemo) handleList(w http.ResponseWriter, r *http.Request) {
	show := r.URL.Query().Get("show")
	if show == "" {
		show = "all"
	}
	query, ok := equipmentLists[show]
	if !ok {
		writeJSON(w, http.StatusBadRequest, equipmentReply{Error: "show must be all, available or out"})
		return
	}
	items, q, err := d.list(r.Context(), query)
	if err != nil {
		equipmentFailed(w, err)
		return
	}
	writeJSON(w, http.StatusOK, equipmentReply{Items: items, Query: q})
}

func (d *equipmentDemo) handleCrews(w http.ResponseWriter, r *http.Request) {
	crews, q, err := d.crews(r.Context())
	if err != nil {
		equipmentFailed(w, err)
		return
	}
	writeJSON(w, http.StatusOK, equipmentReply{Crews: crews, Query: q})
}

func (d *equipmentDemo) handleHistory(w http.ResponseWriter, r *http.Request) {
	history, q, err := d.history(r.Context())
	if err != nil {
		equipmentFailed(w, err)
		return
	}
	writeJSON(w, http.StatusOK, equipmentReply{History: history, Function: historyFunctionSQL, Query: q})
}

func (d *equipmentDemo) handleCheckOut(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 32)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, equipmentReply{Error: "the equipment id must be a number"})
		return
	}
	var body struct {
		Crew int32 `json:"crew"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, equipmentReply{Error: `the request must look like {"crew": 2}`})
		return
	}
	q, err := d.change(r.Context(), sqlCheckOut, body.Crew, id)
	var dbErr *pq.Error
	if errors.As(err, &dbErr) && dbErr.Code == "23503" { // foreign key: no such crew
		writeJSON(w, http.StatusBadRequest, equipmentReply{Error: "there is no crew with that number"})
		return
	}
	answerChange(w, q, err, "someone already has that one")
}

func (d *equipmentDemo) handleReturn(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 32)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, equipmentReply{Error: "the equipment id must be a number"})
		return
	}
	q, err := d.change(r.Context(), sqlReturn, id)
	answerChange(w, q, err, "that one is already back in the yard")
}

func (d *equipmentDemo) handleReset(w http.ResponseWriter, r *http.Request) {
	q, err := d.change(r.Context(), sqlReset)
	answerChange(w, q, err, "there was nothing to reset")
}

// answerChange replies to an UPDATE. Zero rows changed means someone else
// got there first: 409 Conflict. The query is still sent, so the page can
// show that it ran and changed nothing.
func answerChange(w http.ResponseWriter, q *ranQuery, err error, nothingChanged string) {
	switch {
	case err != nil:
		equipmentFailed(w, err)
	case q.Rows == 0:
		writeJSON(w, http.StatusConflict, equipmentReply{Query: q, Error: nothingChanged})
	default:
		writeJSON(w, http.StatusOK, equipmentReply{Query: q})
	}
}

// equipmentFailed logs the real error and tells the visitor only that it
// failed, so database details don't leak.
func equipmentFailed(w http.ResponseWriter, err error) {
	slog.Error("equipment query failed", "err", err)
	writeJSON(w, http.StatusServiceUnavailable, equipmentReply{Error: "the database didn't answer; try again in a moment"})
}
