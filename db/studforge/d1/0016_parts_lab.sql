-- Only operators explicitly granted access in this database may read the queue.
CREATE TABLE IF NOT EXISTS sf_print_reviewers (
  owner TEXT PRIMARY KEY REFERENCES sf_accounts(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS sf_print_requests (
  reference TEXT PRIMARY KEY,
  origin TEXT NOT NULL,
  receipt_hash TEXT NOT NULL UNIQUE,
  reply_hash TEXT UNIQUE,
  fingerprint TEXT NOT NULL,
  contact TEXT NOT NULL,
  brief TEXT NOT NULL CHECK(json_valid(brief)),
  state TEXT NOT NULL DEFAULT 'requested'
    CHECK(state IN ('requested','quoted','declined','accepted','withdrawn')),
  revision INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  updated INTEGER NOT NULL DEFAULT (unixepoch()),
  history TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(history))
);
CREATE INDEX IF NOT EXISTS sf_print_created ON sf_print_requests(origin, created DESC);
CREATE INDEX IF NOT EXISTS sf_print_limit ON sf_print_requests(fingerprint, created);
CREATE INDEX IF NOT EXISTS sf_print_contact ON sf_print_requests(contact, created);
