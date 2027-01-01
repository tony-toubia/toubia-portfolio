-- Public pages: business and early-access requests, and the free AI allowance.
-- Everything that reads these tables fails closed while they do not exist.
CREATE TABLE IF NOT EXISTS sf_leads (
  reference TEXT PRIMARY KEY,
  origin TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('business','ai')),
  contact TEXT NOT NULL,
  brief TEXT NOT NULL CHECK(json_valid(brief) AND length(brief)<=4000),
  fingerprint TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS sf_lead_feed ON sf_leads(origin,created DESC);
CREATE INDEX IF NOT EXISTS sf_lead_limit ON sf_leads(fingerprint,created);

-- One row per visitor and one per day. Buckets are keyed digests, not addresses.
CREATE TABLE IF NOT EXISTS sf_allowance (
  bucket TEXT PRIMARY KEY,
  uses INTEGER NOT NULL CHECK(uses>=0),
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sf_allowance_expiry ON sf_allowance(expires);
