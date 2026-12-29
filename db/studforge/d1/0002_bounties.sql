-- Member requests carry a reviewed, redacted snapshot. They do not encumber stock.
CREATE TABLE IF NOT EXISTS sf_bounties (
  id TEXT PRIMARY KEY, requester TEXT NOT NULL REFERENCES sf_accounts(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL, preview TEXT NOT NULL CHECK(json_valid(preview)),
  created INTEGER NOT NULL DEFAULT (unixepoch()), expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sf_bounty_feed ON sf_bounties(created DESC,id DESC);
CREATE INDEX IF NOT EXISTS sf_bounty_owner ON sf_bounties(requester,request_key,expires);
CREATE INDEX IF NOT EXISTS sf_bounty_expiry ON sf_bounties(expires);
CREATE TRIGGER IF NOT EXISTS sf_reap_requests AFTER INSERT ON sf_bounties BEGIN
  DELETE FROM sf_bounties WHERE expires<=unixepoch();
END;
