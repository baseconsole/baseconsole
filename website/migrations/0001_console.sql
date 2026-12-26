-- Console data for app.baseconsole.dev. Money is held in millionths of a
-- dollar (micro-USD) so that no rounding ever creeps in.
CREATE TABLE users (
  id TEXT PRIMARY KEY,               -- "github:<account id>"
  email TEXT,
  name TEXT,
  created_at TEXT NOT NULL,
  balance_micro INTEGER NOT NULL DEFAULT 0,
  month TEXT NOT NULL DEFAULT '',    -- "YYYY-MM" that month_spent_micro is for
  month_spent_micro INTEGER NOT NULL DEFAULT 0,
  spend_limit_micro INTEGER,         -- monthly cap, NULL for none
  stored_bytes INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,              -- shown in lists; the key itself is never stored
  hash TEXT NOT NULL UNIQUE,         -- SHA-256 of the key
  scope TEXT NOT NULL DEFAULT 'full' CHECK (scope IN ('full','read')),
  created_at TEXT NOT NULL,
  expires_at TEXT,
  last_used_at TEXT,
  revoked_at TEXT
);
CREATE INDEX api_keys_user ON api_keys(user_id);

CREATE TABLE ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  amount_micro INTEGER NOT NULL,
  kind TEXT NOT NULL,                -- 'grant' | 'topup'
  note TEXT NOT NULL,
  ref TEXT NOT NULL UNIQUE           -- stops a credit being applied twice
);
CREATE INDEX ledger_user ON ledger(user_id, created_at);

CREATE TABLE usage_daily (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  key_id TEXT NOT NULL,
  op TEXT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  cost_micro INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, key_id, op)
);

CREATE TABLE request_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  key_id TEXT NOT NULL,
  at TEXT NOT NULL,
  method TEXT NOT NULL,
  op TEXT NOT NULL,
  namespace TEXT,
  status INTEGER NOT NULL,
  ms INTEGER NOT NULL,
  cost_micro INTEGER NOT NULL
);
CREATE INDEX request_log_user ON request_log(user_id, id);
CREATE INDEX request_log_at ON request_log(at);

CREATE TABLE memory (
  user_id TEXT NOT NULL,
  namespace TEXT NOT NULL,
  key TEXT NOT NULL,
  version INTEGER NOT NULL,
  value TEXT NOT NULL,               -- JSON
  bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, namespace, key, version)
);

CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL
);
CREATE INDEX events_user ON events(user_id, id);
