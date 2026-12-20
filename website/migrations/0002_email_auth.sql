-- Rebuild the constraint without losing existing Telegram reviews.
CREATE TABLE reviews_email (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL CHECK (provider IN ('telegram', 'email')),
  provider_user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '' CHECK (length(comment) <= 800),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (provider, provider_user_id)
);
INSERT INTO reviews_email SELECT * FROM reviews;
DROP TABLE reviews;
ALTER TABLE reviews_email RENAME TO reviews;
CREATE INDEX reviews_updated_at_idx ON reviews (updated_at DESC);

CREATE TABLE email_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE email_login_codes (
  email TEXT PRIMARY KEY,
  challenge TEXT NOT NULL UNIQUE,
  code_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  sent_at INTEGER NOT NULL
);
CREATE INDEX email_codes_expiry_idx ON email_login_codes (expires_at);

CREATE TABLE email_rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  resets_at INTEGER NOT NULL
);
CREATE INDEX email_limits_expiry_idx ON email_rate_limits (resets_at);
