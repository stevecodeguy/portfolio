package main

// These tests run without a database, because "go test" runs inside the
// Docker build where there isn't one. The real queries are tested against a
// real PostgreSQL in deploy/smoke-test.sh.

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func equipmentTestSite(t *testing.T) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(newMux(&mailHook{key: []byte(testKey)}, newScanner(),
		newGithubAuth("", "", "https://example.test"), newEquipmentDemo()))
	t.Cleanup(srv.Close)
	return srv
}

func TestEquipmentWithoutDatabase(t *testing.T) {
	srv := equipmentTestSite(t)
	for _, c := range []struct{ method, path string }{
		{"GET", "/api/equipment"},
		{"GET", "/api/equipment/crews"},
		{"GET", "/api/equipment/history"},
		{"POST", "/api/equipment/1/checkout"},
		{"POST", "/api/equipment/1/return"},
		{"POST", "/api/equipment/reset"},
	} {
		req, _ := http.NewRequest(c.method, srv.URL+c.path, strings.NewReader(`{"crew":1}`))
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != http.StatusServiceUnavailable {
			t.Errorf("%s %s without a database: got %d, want 503", c.method, c.path, res.StatusCode)
		}
	}
	// The rest of the server must not care that the database is missing.
	res, err := http.Get(srv.URL + "/api/health")
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusOK {
		t.Errorf("/api/health without a database: got %d, want 200", res.StatusCode)
	}
}

func TestEquipmentChangesNeedPost(t *testing.T) {
	srv := equipmentTestSite(t)
	res, err := http.Get(srv.URL + "/api/equipment/1/checkout")
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusMethodNotAllowed {
		t.Errorf("GET on checkout: got %d, want 405", res.StatusCode)
	}
}

// The website shows this part of equipment.sql. If the markers around it are
// lost, it would show nothing.
func TestHistoryFunctionIsFound(t *testing.T) {
	if !strings.HasPrefix(historyFunctionSQL, "CREATE OR REPLACE FUNCTION save_equipment_history()") ||
		!strings.HasSuffix(historyFunctionSQL, "EXECUTE FUNCTION save_equipment_history();") {
		t.Errorf("got the wrong part of equipment.sql:\n%s", historyFunctionSQL)
	}
}

// A password with symbols must not break the database address.
func TestEquipmentDBAddressEscapesPassword(t *testing.T) {
	got := equipmentDBAddress("db:5432", "postgres", "p@ss/w:rd?")
	want := "postgres://postgres:p%40ss%2Fw%3Ard%3F@db:5432/equipment?sslmode=disable&connect_timeout=5"
	if got != want {
		t.Errorf("got  %s\nwant %s", got, want)
	}
}
