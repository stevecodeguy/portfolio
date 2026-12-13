-- The made-up equipment database behind the demo at /postgres.
--
-- The Go server runs this file as the database's admin user every time it
-- starts (see equipment.go). It throws the old tables away and builds them
-- again. That is fine here because every row is fake.

-- "Today" means today in BC. Without this, dates would jump to the next day
-- every afternoon, because the server's clock is on UTC (world time).
SET timezone = 'America/Vancouver';

DROP TABLE IF EXISTS equipment_history, equipment, crews;

CREATE TABLE crews (
    id   int  PRIMARY KEY,
    name text NOT NULL UNIQUE
);

CREATE TABLE equipment (
    id             int  PRIMARY KEY,
    code           text NOT NULL UNIQUE,
    name           text NOT NULL,
    category       text NOT NULL,

    -- Who has it now. All three are empty when it is in the yard.
    crew_id        int REFERENCES crews (id),
    checked_out_at timestamptz,
    due_back       date,

    -- How the demo starts, used by "Reset". Days are counted from today,
    -- so the dates always look recent.
    start_crew_id  int REFERENCES crews (id),
    start_days_out int,
    start_due_in   int,

    -- The database itself refuses a half-filled check-out.
    CONSTRAINT checked_out_completely CHECK (
        num_nulls(crew_id, checked_out_at, due_back) IN (0, 3)
    )
);

INSERT INTO crews (id, name) VALUES
    (1, 'Paving Crew A'),
    (2, 'Paving Crew B'),
    (3, 'Grading Crew'),
    (4, 'Night Crew');

INSERT INTO equipment
    (id, code, name, category, start_crew_id, start_days_out, start_due_in)
VALUES
    ( 1, 'PV-01', 'Tracked asphalt paver',        'Paving',     1,    2,    3),
    ( 2, 'PV-02', 'Wheeled asphalt paver',        'Paving',     NULL, NULL, NULL),
    ( 3, 'MT-01', 'Material transfer vehicle',    'Paving',     NULL, NULL, NULL),
    ( 4, 'RL-01', 'Double-drum roller',           'Compaction', 1,    2,    3),
    ( 5, 'RL-02', 'Rubber-tire roller',           'Compaction', NULL, NULL, NULL),
    ( 6, 'PC-01', 'Plate compactor',              'Compaction', 3,    9,    -2),
    ( 7, 'CM-01', 'Cold milling machine',         'Milling',    4,    1,    1),
    ( 8, 'SW-01', 'Skid steer with sweeper',      'Milling',    NULL, NULL, NULL),
    ( 9, 'TK-01', 'Tack coat spray truck',        'Trucks',     NULL, NULL, NULL),
    (10, 'WT-01', 'Water truck',                  'Trucks',     2,    0,    5),
    (11, 'LT-01', 'Light tower',                  'Site',       NULL, NULL, NULL),
    (12, 'MB-01', 'Traffic message board',        'Site',       NULL, NULL, NULL);

UPDATE equipment
SET    crew_id        = start_crew_id,
       checked_out_at = now() - start_days_out * interval '1 day',
       due_back       = CURRENT_DATE + start_due_in;

-- Who had each machine before and after every change. An empty crew means it
-- was in the yard.
CREATE TABLE equipment_history (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    equipment_id int NOT NULL REFERENCES equipment (id),
    old_crew_id  int REFERENCES crews (id),
    new_crew_id  int REFERENCES crews (id),
    changed_at   timestamptz NOT NULL DEFAULT now()
);

-- The website shows the part between the next line and "website:end".
-- website:start
CREATE OR REPLACE FUNCTION save_equipment_history()
RETURNS trigger
LANGUAGE plpgsql
-- Runs as the admin user, so the website can't write history itself.
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    new_id bigint;
BEGIN
    INSERT INTO equipment_history (equipment_id, old_crew_id, new_crew_id)
    VALUES (NEW.id, OLD.crew_id, NEW.crew_id)
    RETURNING id INTO new_id;

    -- Keep the newest 100 changes. SKIP LOCKED: if someone else is
    -- already deleting a row, leave it to them instead of waiting.
    DELETE FROM equipment_history
    WHERE id IN (
        SELECT id FROM equipment_history
        WHERE  id <= new_id - 100
        FOR UPDATE SKIP LOCKED
    );
    RETURN NULL;
END
$$;

-- Run it each time a machine changes hands.
CREATE TRIGGER equipment_changed
AFTER UPDATE ON equipment
FOR EACH ROW
WHEN (OLD.crew_id IS DISTINCT FROM NEW.crew_id)
EXECUTE FUNCTION save_equipment_history();
-- website:end

-- The website does not use the admin user. It uses "equipment_app", which
-- may read all three tables and change only the three check-out columns. It
-- can't add, delete or rename anything, or touch the history. Go sets a new random password for it at
-- every start.
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'equipment_app') THEN
        CREATE ROLE equipment_app LOGIN;
    END IF;
END
$$;
ALTER ROLE equipment_app SET statement_timeout = '3s';
ALTER ROLE equipment_app SET timezone = 'America/Vancouver';
GRANT SELECT ON crews, equipment, equipment_history TO equipment_app;
GRANT UPDATE (crew_id, checked_out_at, due_back) ON equipment TO equipment_app;
