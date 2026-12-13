// The shape of every reply the Go server sends to this site. TypeScript
// trusts these and can't check the server itself, so when a reply changes in
// server/*.go, change it here too.

// GET /api/health (server/main.go)
export type Health = { status: string; version: string };

// Any reply that only explains what went wrong.
export type ErrorReply = { error: string };

// GET /api/scan (server/scan.go)
export type ScanCheck = {
  id: string;
  title: string;
  why: string;
  expect: string;
  got: string;
  state: 'pass' | 'fail' | 'skip';
};
export type ScanReport = { target: string; checks: ScanCheck[]; ms: number };

// GET /api/auth/status and GET /api/me (server/auth.go)
export type AuthStatus = { enabled: boolean };
export type Session = {
  iss: string;
  sub: string;
  login: string;
  name?: string;
  avatar?: string;
  iat: number; // seconds since 1970
  exp: number; // seconds since 1970
};

// /api/equipment/... (server/equipment.go). Which parts are sent depends on
// the request, so all of them are optional.
export type Equipment = {
  id: number;
  code: string;
  name: string;
  category: string;
  crew: string | null; // null when it's in the yard
  checkedOutAt: string | null;
  dueBack: string | null; // like 2026-12-14
  overdue: boolean;
};
export type Crew = { id: number; name: string };
export type HistoryItem = {
  id: number;
  code: string;
  name: string;
  oldCrew: string | null; // null when it was in the yard
  newCrew: string | null;
  changedAt: string;
};
export type RanQuery = {
  sql: string;
  params: (string | number | boolean | null)[]; // the values for $1, $2, ... in order
  rows: number;
  ms: number;
};
export type EquipmentReply = {
  items?: Equipment[];
  crews?: Crew[];
  history?: HistoryItem[];
  function?: string; // the SQL that fills the history
  query?: RanQuery;
  error?: string;
};
