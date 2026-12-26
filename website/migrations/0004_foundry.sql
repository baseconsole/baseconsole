-- One Foundry organisation per console account. org_id is NULL only while
-- Foundry is being asked for it.
CREATE TABLE foundry_orgs (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  org_id TEXT,
  created_at TEXT NOT NULL
);
