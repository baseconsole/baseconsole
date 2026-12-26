-- Model gateway, per-key budgets and connected sandbox servers. Additive
-- only: nothing from 0001 is dropped or rewritten.

-- A model provider the account holder connected with their own key. The key
-- is stored encrypted (AES-256-GCM); only its last four characters are shown.
CREATE TABLE providers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  slug TEXT NOT NULL,                -- the "provider/" part of a model name
  base_url TEXT NOT NULL,
  key_enc TEXT NOT NULL,
  key_hint TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, slug)
);

-- What the provider charges, as entered by the account holder. Micro-USD per
-- million tokens. model '*' is the default for that provider.
CREATE TABLE model_prices (
  user_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  model TEXT NOT NULL,
  input_micro INTEGER NOT NULL,
  output_micro INTEGER NOT NULL,
  PRIMARY KEY (provider_id, model)
);

-- A monthly budget. A key points at one; a rotated key keeps pointing at the
-- same one, so rotating does not reset what has been used.
CREATE TABLE budgets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_limit INTEGER,               -- NULL for none
  cost_limit_micro INTEGER,          -- NULL for none
  models TEXT NOT NULL DEFAULT '',   -- allowed models, one per line; '' for any
  month TEXT NOT NULL DEFAULT '',
  tokens_used INTEGER NOT NULL DEFAULT 0,
  cost_used_micro INTEGER NOT NULL DEFAULT 0
);
ALTER TABLE api_keys ADD COLUMN budget_id TEXT;

CREATE TABLE gateway_usage (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  key_id TEXT NOT NULL,
  model TEXT NOT NULL,               -- "provider/model"
  requests INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_micro INTEGER NOT NULL DEFAULT 0,  -- estimated provider cost, not a BaseConsole charge
  estimated INTEGER NOT NULL DEFAULT 0,   -- calls whose tokens the provider did not report
  PRIMARY KEY (user_id, day, key_id, model)
);

ALTER TABLE request_log ADD COLUMN input_tokens INTEGER;
ALTER TABLE request_log ADD COLUMN output_tokens INTEGER;

-- The account holder's own BaseConsole server, for sandboxes.
CREATE TABLE runners (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  base_url TEXT NOT NULL,
  key_enc TEXT NOT NULL,
  key_hint TEXT NOT NULL,
  created_at TEXT NOT NULL
);
