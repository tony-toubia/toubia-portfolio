-- Production registration is closed by default. Only the digest is persisted.
CREATE TABLE IF NOT EXISTS sf_invites (
  token_hash TEXT PRIMARY KEY,
  owner TEXT NOT NULL UNIQUE,
  origin TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS sf_redeem_invite AFTER INSERT ON sf_accounts BEGIN
  DELETE FROM sf_invites WHERE owner=NEW.id AND origin=NEW.origin;
END;
CREATE TRIGGER IF NOT EXISTS sf_reap_invites AFTER INSERT ON sf_invites BEGIN
  DELETE FROM sf_invites WHERE expires<=unixepoch();
END;
