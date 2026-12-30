-- Isolated test database after 0008 only. Keep signed events minimal.
CREATE TABLE IF NOT EXISTS sf_test_inbox (
    id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES sf_test_orders(id),
    payload TEXT NOT NULL CHECK(json_valid(payload)), received INTEGER NOT NULL DEFAULT(unixepoch()),
    handled INTEGER, attempts INTEGER NOT NULL DEFAULT 0, retry INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS sf_inbox_order ON sf_test_inbox(order_id,handled,retry);
CREATE TABLE IF NOT EXISTS sf_test_signals (
    channel TEXT PRIMARY KEY, last_seen INTEGER NOT NULL, topic TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sf_test_shipping (
    order_id TEXT PRIMARY KEY REFERENCES sf_test_orders(id), status TEXT NOT NULL
        CHECK(status IN ('transit','delivered','failure','returned')), updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sf_test_evidence (
    order_id TEXT NOT NULL REFERENCES sf_test_cases(order_id), owner TEXT NOT NULL REFERENCES sf_accounts(id),
    photo TEXT NOT NULL CHECK(length(photo)<=120000), expires INTEGER NOT NULL,
    PRIMARY KEY(order_id,owner)
);
CREATE INDEX IF NOT EXISTS sf_evidence_expiry ON sf_test_evidence(expires);
CREATE TRIGGER IF NOT EXISTS sf_evidence_resolved AFTER UPDATE OF decision ON sf_test_cases
    WHEN NEW.decision IS NOT NULL BEGIN
    DELETE FROM sf_test_evidence WHERE order_id=NEW.order_id;
END;
CREATE TABLE IF NOT EXISTS sf_test_finance (
    order_id TEXT NOT NULL REFERENCES sf_test_orders(id), kind TEXT NOT NULL CHECK(kind IN ('charge','payout','refund','transfer')),
    amount INTEGER NOT NULL, fee INTEGER NOT NULL, net INTEGER NOT NULL, available INTEGER NOT NULL,
    checked INTEGER NOT NULL DEFAULT(unixepoch()), PRIMARY KEY(order_id,kind)
);

-- Record dispatch even if the first notification received is a later scan.
-- Milestones, cancellation protection and notices commit with the scan.
CREATE TRIGGER IF NOT EXISTS sf_shipping_initial AFTER INSERT ON sf_test_shipping BEGIN
    INSERT OR IGNORE INTO sf_test_delivery_events(order_id,event,source)
        SELECT NEW.order_id,'transit',CASE WHEN mode='simulate' THEN 'simulate' ELSE 'shippo' END
        FROM sf_test_orders WHERE id=NEW.order_id;
    INSERT OR IGNORE INTO sf_test_delivery_events(order_id,event,source)
        SELECT NEW.order_id,'delivered','shippo' WHERE NEW.status='delivered';
    INSERT OR IGNORE INTO sf_test_notices(order_id,event)
        SELECT NEW.order_id,NEW.status WHERE NEW.status IN ('failure','returned');
END;
CREATE TRIGGER IF NOT EXISTS sf_shipping_progress AFTER UPDATE OF status ON sf_test_shipping BEGIN
    INSERT OR IGNORE INTO sf_test_delivery_events(order_id,event,source)
        SELECT NEW.order_id,'delivered','shippo' WHERE NEW.status='delivered';
    INSERT OR IGNORE INTO sf_test_notices(order_id,event)
        SELECT NEW.order_id,NEW.status WHERE NEW.status IN ('failure','returned');
END;
