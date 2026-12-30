-- Dedicated checkout test DB only. Apply after 0009. No provider payloads or free text.
CREATE TABLE IF NOT EXISTS sf_test_ratings (
    order_id TEXT PRIMARY KEY REFERENCES sf_test_orders(id),
    stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5),
    detail TEXT NOT NULL CHECK(detail IN ('matched','missing','wrong','damaged','condition','not_received')),
    created INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE TABLE IF NOT EXISTS sf_test_support (
    id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES sf_test_orders(id),
    category TEXT NOT NULL CHECK(category IN ('payment','refund','shipping','expired','accuracy','balance','appeal')),
    reporter TEXT NOT NULL REFERENCES sf_accounts(id), assigned TEXT REFERENCES sf_accounts(id),
    parent TEXT UNIQUE REFERENCES sf_test_support(id),
    opened INTEGER NOT NULL DEFAULT(unixepoch()), revision INTEGER NOT NULL DEFAULT 0,
    updated INTEGER NOT NULL DEFAULT(unixepoch()), actor TEXT NOT NULL REFERENCES sf_accounts(id),
    event TEXT NOT NULL DEFAULT 'opened', closed INTEGER,
    CHECK((category='appeal')=(parent IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS sf_test_one_open_help ON sf_test_support(order_id,category) WHERE closed IS NULL;
CREATE TABLE IF NOT EXISTS sf_test_support_log (
    ticket TEXT NOT NULL REFERENCES sf_test_support(id), revision INTEGER NOT NULL,
    actor TEXT NOT NULL REFERENCES sf_accounts(id), event TEXT NOT NULL, recorded INTEGER NOT NULL,
    PRIMARY KEY(ticket,revision)
);
CREATE TRIGGER IF NOT EXISTS sf_test_support_open AFTER INSERT ON sf_test_support BEGIN
    INSERT INTO sf_test_support_log VALUES(NEW.id,0,NEW.actor,'opened',NEW.opened);
    INSERT OR IGNORE INTO sf_test_notices(order_id,event) VALUES(NEW.order_id,'help_'||NEW.id||'_0');
END;
CREATE TRIGGER IF NOT EXISTS sf_test_support_history AFTER UPDATE ON sf_test_support BEGIN
    INSERT INTO sf_test_support_log VALUES(NEW.id,NEW.revision,NEW.actor,NEW.event,NEW.updated);
    INSERT OR IGNORE INTO sf_test_notices(order_id,event) VALUES(NEW.order_id,'help_'||NEW.id||'_'||NEW.revision);
END;
CREATE TRIGGER IF NOT EXISTS sf_test_feedback_news AFTER INSERT ON sf_test_ratings BEGIN
    INSERT OR IGNORE INTO sf_test_notices(order_id,event) VALUES(NEW.order_id,'rated');
END;
-- Each upheld finding stands independently. Winning an appeal clears only that finding.
CREATE VIEW IF NOT EXISTS sf_test_restricted AS
    SELECT DISTINCT t.seller,t.mode FROM sf_test_support h JOIN sf_test_orders t ON t.id=h.order_id
    WHERE h.event IN ('suspended','terminated') AND h.closed IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM sf_test_support a WHERE a.parent=h.id AND a.event='overturned');
-- Backstop concurrent sales even if the seller was cleared when a request began.
CREATE TRIGGER IF NOT EXISTS sf_test_restrict_publish BEFORE INSERT ON sf_listings
WHEN EXISTS (SELECT 1 FROM sf_test_restricted WHERE seller=NEW.seller) BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_restrict_reserve BEFORE UPDATE OF buyer,hold_until ON sf_listings
WHEN NEW.buyer IS NOT NULL AND (NEW.buyer IS NOT OLD.buyer OR OLD.hold_until<=unixepoch())
 AND EXISTS (SELECT 1 FROM sf_test_restricted WHERE seller=NEW.seller) BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_restrict_offer BEFORE INSERT ON sf_offers
WHEN EXISTS (SELECT 1 FROM sf_test_restricted WHERE seller=NEW.supplier) BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_restrict_accept BEFORE UPDATE OF state ON sf_offers
WHEN NEW.state='accepted' AND EXISTS (SELECT 1 FROM sf_test_restricted WHERE seller=NEW.supplier)
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_restrict_counter BEFORE INSERT ON sf_counters
WHEN EXISTS (SELECT 1 FROM sf_test_restricted r JOIN sf_offers o ON o.supplier=r.seller WHERE o.id=NEW.offer)
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_restrict_quote BEFORE INSERT ON sf_test_orders
WHEN EXISTS (SELECT 1 FROM sf_test_restricted WHERE seller=NEW.seller AND mode=NEW.mode)
BEGIN SELECT RAISE(IGNORE); END;

-- Index only matched, provider-confirmed test movements. Never store raw Stripe responses.
CREATE TABLE IF NOT EXISTS sf_test_activity (
    txn TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES sf_test_orders(id),
    side TEXT NOT NULL CHECK(side IN ('seller','platform')), kind TEXT NOT NULL,
    amount INTEGER NOT NULL, fee INTEGER NOT NULL, posted INTEGER NOT NULL, available INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sf_test_activity_order ON sf_test_activity(order_id,side,kind);
CREATE INDEX IF NOT EXISTS sf_test_support_order ON sf_test_support(order_id,category);
CREATE INDEX IF NOT EXISTS sf_test_orders_seller ON sf_test_orders(seller,mode,paid);
-- Reviewing a kit dispute alone must not grant access to the platform balance.
CREATE TABLE IF NOT EXISTS sf_test_finance_readers (owner TEXT PRIMARY KEY REFERENCES sf_accounts(id));
CREATE TABLE IF NOT EXISTS sf_test_charges (
    order_id TEXT PRIMARY KEY REFERENCES sf_test_orders(id), charge TEXT NOT NULL UNIQUE
);
