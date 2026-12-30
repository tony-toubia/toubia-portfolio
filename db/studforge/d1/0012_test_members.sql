-- Only for the isolated checkout test database, after 0011. No live migration.
CREATE TABLE IF NOT EXISTS sf_test_keys (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES sf_accounts(id) ON DELETE CASCADE,
    credential TEXT NOT NULL UNIQUE, public_key TEXT NOT NULL, counter INTEGER NOT NULL,
    created INTEGER NOT NULL DEFAULT(unixepoch()), last_used INTEGER, retired INTEGER
);
CREATE INDEX IF NOT EXISTS sf_test_key_owner ON sf_test_keys(owner,retired);
INSERT OR IGNORE INTO sf_test_keys(id,owner,credential,public_key,counter,created)
    SELECT lower(hex(randomblob(16))),id,credential,public_key,counter,created FROM sf_accounts;
CREATE TRIGGER IF NOT EXISTS sf_test_first_key AFTER INSERT ON sf_accounts BEGIN
    INSERT INTO sf_test_keys(id,owner,credential,public_key,counter)
        VALUES(lower(hex(randomblob(16))),NEW.id,NEW.credential,NEW.public_key,NEW.counter);
END;
CREATE TRIGGER IF NOT EXISTS sf_test_key_count AFTER UPDATE OF counter ON sf_test_keys BEGIN
    UPDATE sf_accounts SET counter=NEW.counter WHERE id=NEW.owner AND credential=NEW.credential;
END;
CREATE TABLE IF NOT EXISTS sf_test_key_actions (
    token_hash TEXT PRIMARY KEY, session_hash TEXT NOT NULL REFERENCES sf_sessions(token_hash) ON DELETE CASCADE,
    owner TEXT NOT NULL REFERENCES sf_accounts(id), purpose TEXT NOT NULL, target TEXT NOT NULL,
    challenge TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sf_test_key_events (
    id INTEGER PRIMARY KEY, owner TEXT NOT NULL REFERENCES sf_accounts(id),
    event TEXT NOT NULL, recorded INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE INDEX IF NOT EXISTS sf_test_key_history ON sf_test_key_events(owner,recorded);
CREATE TRIGGER IF NOT EXISTS sf_test_backup_added AFTER INSERT ON sf_test_keys
WHEN EXISTS(SELECT 1 FROM sf_test_keys WHERE owner=NEW.owner AND id<>NEW.id) BEGIN
    INSERT INTO sf_test_key_events(owner,event) VALUES(NEW.owner,'added');
END;
CREATE TRIGGER IF NOT EXISTS sf_test_key_removed AFTER UPDATE OF retired ON sf_test_keys
WHEN OLD.retired IS NULL AND NEW.retired IS NOT NULL BEGIN
    -- Replace the legacy primary pointer so the lost credential stays unusable
    -- even when the test checkout feature is turned off.
    UPDATE sf_accounts SET (credential,public_key,counter)=(
        SELECT credential,public_key,counter FROM sf_test_keys
        WHERE owner=NEW.owner AND retired IS NULL ORDER BY created,id LIMIT 1)
        WHERE id=NEW.owner AND credential=NEW.credential;
    INSERT INTO sf_test_key_events(owner,event) VALUES(NEW.owner,'removed');
    DELETE FROM sf_sessions WHERE owner=NEW.owner;
END;
CREATE TABLE IF NOT EXISTS sf_test_limits (
    bucket TEXT PRIMARY KEY, uses INTEGER NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sf_test_limit_expiry ON sf_test_limits(expires);
CREATE TABLE IF NOT EXISTS sf_test_reports (
    id TEXT PRIMARY KEY, mode TEXT NOT NULL CHECK(mode IN ('simulate','sandbox')),
    kind TEXT NOT NULL CHECK(kind IN ('listing','bounty','offer')), ref TEXT NOT NULL,
    reporter TEXT NOT NULL REFERENCES sf_accounts(id), subject TEXT NOT NULL REFERENCES sf_accounts(id),
    reason TEXT NOT NULL CHECK(reason IN ('misleading','counterfeit','contact','abuse','spam','privacy')),
    opened INTEGER NOT NULL DEFAULT(unixepoch()), reviewer TEXT REFERENCES sf_accounts(id),
    appealed INTEGER, reviewed INTEGER, appeal_reviewer TEXT REFERENCES sf_accounts(id),
    appeal_result TEXT CHECK(appeal_result IN ('upheld','restored')),
    outcome TEXT CHECK(outcome IN ('dismissed','hidden','paused')), decided INTEGER,
    CHECK(appeal_reviewer IS NULL OR appeal_reviewer NOT IN (reporter,subject,reviewer)),
    CHECK((appeal_result IS NULL)=(reviewed IS NULL)),
    CHECK(reporter<>subject), CHECK(reviewer IS NULL OR reviewer NOT IN (reporter,subject)),
    CHECK((outcome IS NULL)=(decided IS NULL)), UNIQUE(mode,kind,ref,reporter)
);
CREATE INDEX IF NOT EXISTS sf_test_report_subject ON sf_test_reports(subject,decided);
CREATE INDEX IF NOT EXISTS sf_test_report_target ON sf_test_reports(kind,ref,outcome);
CREATE INDEX IF NOT EXISTS sf_test_report_owner ON sf_test_reports(reporter,opened);
CREATE VIEW IF NOT EXISTS sf_test_hidden AS
    SELECT kind,ref FROM sf_test_reports WHERE outcome IN ('hidden','paused') AND appeal_result IS NOT 'restored';
CREATE VIEW IF NOT EXISTS sf_test_paused AS
    SELECT subject AS owner FROM sf_test_reports WHERE outcome='paused' AND appeal_result IS NOT 'restored' AND decided>unixepoch()-604800;
-- Preserve holds and existing fulfillment. Stop new sales even if moderation
-- completed while the server was checking a photo, stock or offer terms.
CREATE TRIGGER IF NOT EXISTS sf_test_pause_listing BEFORE INSERT ON sf_listings
WHEN NEW.seller IN (SELECT owner FROM sf_test_paused) BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_pause_bounty BEFORE INSERT ON sf_bounties
WHEN NEW.requester IN (SELECT owner FROM sf_test_paused) BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_hide_listing BEFORE UPDATE OF buyer,hold_until ON sf_listings
WHEN NEW.buyer IS NOT NULL AND (NEW.buyer IS NOT OLD.buyer OR OLD.hold_until<=unixepoch())
    AND (EXISTS(SELECT 1 FROM sf_test_hidden WHERE kind='listing' AND ref=NEW.id)
    OR EXISTS(SELECT 1 FROM sf_test_paused WHERE owner IN (NEW.seller,NEW.buyer)))
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_hide_bounty BEFORE INSERT ON sf_offers
WHEN EXISTS(SELECT 1 FROM sf_test_hidden WHERE kind='bounty' AND ref=NEW.bounty)
    OR NEW.supplier IN (SELECT owner FROM sf_test_paused)
    OR EXISTS(SELECT 1 FROM sf_bounties b JOIN sf_test_paused p ON p.owner=b.requester WHERE b.id=NEW.bounty)
BEGIN SELECT RAISE(IGNORE); END;
CREATE VIEW IF NOT EXISTS sf_test_blocked_offer AS
    SELECT o.id FROM sf_offers o JOIN sf_bounties b ON b.id=o.bounty
    WHERE EXISTS(SELECT 1 FROM sf_test_hidden h WHERE (h.kind='offer' AND h.ref=o.id) OR (h.kind='bounty' AND h.ref=o.bounty))
       OR EXISTS(SELECT 1 FROM sf_test_paused p WHERE p.owner IN (o.supplier,b.requester));
CREATE TRIGGER IF NOT EXISTS sf_test_hide_offer BEFORE UPDATE OF state ON sf_offers
WHEN NEW.state='accepted' AND NEW.id IN (SELECT id FROM sf_test_blocked_offer)
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_hide_counter BEFORE INSERT ON sf_counters
WHEN NEW.offer IN (SELECT id FROM sf_test_blocked_offer) BEGIN SELECT RAISE(IGNORE); END;
-- Short-lived ceremonies use opaque cookie digests. Only the digest of a
-- recovery code is stored. Rotating or revoking it also invalidates challenges.
CREATE TABLE IF NOT EXISTS sf_test_codes (
    owner TEXT PRIMARY KEY REFERENCES sf_accounts(id) ON DELETE CASCADE, digest TEXT UNIQUE NOT NULL,
    created INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE TABLE IF NOT EXISTS sf_test_restore (
    token_hash TEXT PRIMARY KEY, digest TEXT NOT NULL REFERENCES sf_test_codes(digest) ON DELETE CASCADE,
    challenge TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE VIEW IF NOT EXISTS sf_test_ordinary AS
    SELECT a.id,a.origin FROM sf_accounts a
    WHERE NOT EXISTS(SELECT 1 FROM sf_test_reviewers WHERE owner=a.id)
      AND NOT EXISTS(SELECT 1 FROM sf_test_finance_readers WHERE owner=a.id);
CREATE TRIGGER IF NOT EXISTS sf_test_disable_recovery_staff AFTER INSERT ON sf_test_reviewers BEGIN
    DELETE FROM sf_test_codes WHERE owner=NEW.owner;
END;
CREATE TRIGGER IF NOT EXISTS sf_test_disable_recovery_finance AFTER INSERT ON sf_test_finance_readers BEGIN
    DELETE FROM sf_test_codes WHERE owner=NEW.owner;
END;
CREATE TRIGGER IF NOT EXISTS sf_test_revoke_key_code AFTER UPDATE OF retired ON sf_test_keys
WHEN OLD.retired IS NULL AND NEW.retired IS NOT NULL BEGIN
    DELETE FROM sf_test_codes WHERE owner=NEW.owner;
END;
-- All replacement steps commit or roll back together. No code can be reused
-- even if two browsers submit different new credentials at once.
CREATE TABLE IF NOT EXISTS sf_test_replacement (
    owner TEXT PRIMARY KEY REFERENCES sf_accounts(id), credential TEXT NOT NULL,
    public_key TEXT NOT NULL, counter INTEGER NOT NULL, next_digest TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS sf_test_restore_keys AFTER INSERT ON sf_test_replacement BEGIN
    INSERT INTO sf_test_keys(id,owner,credential,public_key,counter,last_used)
        VALUES(lower(hex(randomblob(16))),NEW.owner,NEW.credential,NEW.public_key,NEW.counter,unixepoch());
    UPDATE sf_test_keys SET retired=unixepoch() WHERE owner=NEW.owner AND credential<>NEW.credential AND retired IS NULL;
    UPDATE sf_accounts SET credential=NEW.credential,public_key=NEW.public_key,counter=NEW.counter WHERE id=NEW.owner;
    DELETE FROM sf_sessions WHERE owner=NEW.owner;
    DELETE FROM sf_test_codes WHERE owner=NEW.owner;
    INSERT INTO sf_test_codes(owner,digest) VALUES(NEW.owner,NEW.next_digest);
    INSERT INTO sf_test_key_events(owner,event) VALUES(NEW.owner,'restored');
    DELETE FROM sf_test_replacement WHERE owner=NEW.owner;
END;
CREATE TRIGGER IF NOT EXISTS sf_test_code_event AFTER INSERT ON sf_test_codes BEGIN
    INSERT INTO sf_test_key_events(owner,event) VALUES(NEW.owner,'issued');
END;
CREATE TRIGGER IF NOT EXISTS sf_test_code_revoked AFTER DELETE ON sf_test_codes BEGIN
    INSERT INTO sf_test_key_events(owner,event) VALUES(OLD.owner,'revoked');
END;
-- Opportunistic cleanup runs once per UTC day on test activity, in addition to
-- the existing scheduled inbox and evidence cleanup. No live records.
CREATE TABLE IF NOT EXISTS sf_test_sweep (slot INTEGER PRIMARY KEY CHECK(slot=1), day INTEGER NOT NULL);
CREATE TRIGGER IF NOT EXISTS sf_test_sweep_daily AFTER INSERT ON sf_test_limits
WHEN NOT EXISTS(SELECT 1 FROM sf_test_sweep WHERE day=unixepoch()/86400) BEGIN
    DELETE FROM sf_test_limits WHERE expires<=unixepoch();
    DELETE FROM sf_test_restore WHERE expires<=unixepoch();
    DELETE FROM sf_test_key_actions WHERE expires<=unixepoch();
    DELETE FROM sf_challenges WHERE expires<=unixepoch();
    DELETE FROM sf_sessions WHERE expires<=unixepoch();
    DELETE FROM sf_test_key_events WHERE recorded<unixepoch()-7776000;
    DELETE FROM sf_test_reports WHERE outcome='dismissed' AND decided<unixepoch()-7776000;
    DELETE FROM sf_test_reports WHERE appeal_result='restored' AND reviewed<unixepoch()-7776000;
    UPDATE sf_listings SET photo=NULL WHERE photo IS NOT NULL
        AND coalesce(withdrawn,expires)<unixepoch()-2592000 AND coalesce(hold_until,0)<unixepoch()
        AND NOT EXISTS(SELECT 1 FROM sf_test_reports r WHERE r.kind='listing' AND r.ref=sf_listings.id
            AND (r.decided IS NULL OR (r.appealed IS NOT NULL AND r.reviewed IS NULL)));
    INSERT INTO sf_test_sweep(slot,day) VALUES(1,unixepoch()/86400) ON CONFLICT(slot) DO UPDATE SET day=excluded.day;
END;
