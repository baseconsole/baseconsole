-- One-time links for signing in by email. Only the SHA-256 of a link's token
-- is kept, and the row is deleted when the link is used.
CREATE TABLE login_tokens (
  hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX login_tokens_email ON login_tokens(email, created_at);
