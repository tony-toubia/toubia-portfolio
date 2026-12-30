-- Dedicated test database only. No collection writes. Each order owns one
-- immutable, grouped packing list and a paired test inventory journal.
CREATE TABLE IF NOT EXISTS sf_test_receipts (
    order_id TEXT PRIMARY KEY REFERENCES sf_test_orders(id),
    title TEXT NOT NULL, contents TEXT NOT NULL CHECK(json_valid(contents)),
    units INTEGER NOT NULL CHECK(units>0), created INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE TABLE IF NOT EXISTS sf_test_moves (
    order_id TEXT PRIMARY KEY REFERENCES sf_test_receipts(order_id),
    units INTEGER NOT NULL CHECK(units>0), recorded INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE VIEW IF NOT EXISTS sf_test_inventory AS
    SELECT m.order_id,t.seller AS owner,-m.units AS delta,m.recorded FROM sf_test_moves m JOIN sf_test_orders t ON t.id=m.order_id
    UNION ALL
    SELECT m.order_id,t.buyer,m.units,m.recorded FROM sf_test_moves m JOIN sf_test_orders t ON t.id=m.order_id;

-- A test reviewer must be provisioned separately and cannot be a party.
CREATE TABLE IF NOT EXISTS sf_test_reviewers (owner TEXT PRIMARY KEY REFERENCES sf_accounts(id));
CREATE TABLE IF NOT EXISTS sf_test_cases (
    order_id TEXT PRIMARY KEY REFERENCES sf_test_orders(id),
    opened INTEGER NOT NULL DEFAULT(unixepoch()), escalated INTEGER, reviewer TEXT REFERENCES sf_accounts(id),
    decision TEXT CHECK(decision IN ('refund','release','accepted')), decided INTEGER,
    CHECK((decision IS NULL)=(decided IS NULL))
);
CREATE TABLE IF NOT EXISTS sf_test_refunds (
    order_id TEXT PRIMARY KEY REFERENCES sf_test_orders(id), reason TEXT NOT NULL CHECK(reason IN ('cancel','issue','decision')),
    started INTEGER NOT NULL DEFAULT(unixepoch()), amount INTEGER NOT NULL CHECK(amount>0),
    charge TEXT UNIQUE, refund TEXT UNIQUE,
    status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','pending','succeeded','failed')),
    postage TEXT NOT NULL CHECK(postage IN ('none','requested','checking','queued','succeeded','review')),
    label_refund TEXT UNIQUE
);
CREATE TABLE IF NOT EXISTS sf_test_notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT NOT NULL REFERENCES sf_test_orders(id),
    event TEXT NOT NULL, created INTEGER NOT NULL DEFAULT(unixepoch()),
    buyer_read INTEGER, seller_read INTEGER, UNIQUE(order_id,event)
);
CREATE TRIGGER IF NOT EXISTS sf_test_order_news AFTER UPDATE OF state ON sf_test_orders
WHEN NEW.state<>OLD.state AND NEW.state IN ('quoted','paid','label','review','closed','void') BEGIN
    INSERT OR IGNORE INTO sf_test_notices(order_id,event) VALUES(NEW.id,
        CASE WHEN NEW.state='closed' AND NEW.paid IS NULL THEN 'cancelled' ELSE NEW.state END);
END;
CREATE TRIGGER IF NOT EXISTS sf_test_delivery_news AFTER INSERT ON sf_test_delivery_events BEGIN
    INSERT OR IGNORE INTO sf_test_notices(order_id,event) VALUES(NEW.order_id,NEW.event);
    INSERT INTO sf_test_cases(order_id) SELECT NEW.order_id WHERE NEW.event='issue';
    UPDATE sf_test_cases SET decision='accepted',decided=unixepoch()
      WHERE order_id=NEW.order_id AND NEW.event='accepted' AND decision IS NULL;
    INSERT INTO sf_test_moves(order_id,units) SELECT order_id,units FROM sf_test_receipts
      WHERE order_id=NEW.order_id AND NEW.event='accepted';
END;
CREATE TRIGGER IF NOT EXISTS sf_test_escalation_news AFTER UPDATE OF escalated ON sf_test_cases BEGIN
    INSERT INTO sf_test_notices(order_id,event) VALUES(NEW.order_id,'escalated');
END;
CREATE TRIGGER IF NOT EXISTS sf_test_resolution AFTER UPDATE OF decision ON sf_test_cases
WHEN NEW.decision IN ('release','refund') BEGIN
    INSERT INTO sf_test_notices(order_id,event) VALUES(NEW.order_id,'decision_'||NEW.decision);
    INSERT INTO sf_test_moves(order_id,units) SELECT order_id,units FROM sf_test_receipts
      WHERE order_id=NEW.order_id AND NEW.decision='release';
    INSERT INTO sf_test_refunds(order_id,amount,reason,postage)
      SELECT id,json_extract(quote,'$.total'),'decision','none' FROM sf_test_orders
      WHERE id=NEW.order_id AND NEW.decision='refund' AND NOT EXISTS(SELECT 1 FROM sf_test_refunds WHERE order_id=NEW.order_id);
END;
CREATE TRIGGER IF NOT EXISTS sf_test_refund_news AFTER INSERT ON sf_test_refunds BEGIN
    INSERT INTO sf_test_notices(order_id,event) VALUES(NEW.order_id,'refund_requested');
    UPDATE sf_test_cases SET decision='refund',decided=unixepoch()
      WHERE order_id=NEW.order_id AND decision IS NULL AND NEW.reason='issue';
END;
CREATE TRIGGER IF NOT EXISTS sf_test_refund_progress AFTER UPDATE OF status,postage ON sf_test_refunds BEGIN
    INSERT OR IGNORE INTO sf_test_notices(order_id,event)
      SELECT NEW.order_id,'refund_'||NEW.status WHERE NEW.status<>OLD.status;
    INSERT OR IGNORE INTO sf_test_notices(order_id,event)
      SELECT NEW.order_id,'label_'||NEW.postage WHERE NEW.postage<>OLD.postage AND NEW.postage IN ('succeeded','review');
    UPDATE sf_test_orders SET state='closed' WHERE id=NEW.order_id AND state IN ('paid','label')
      AND NEW.status='succeeded' AND NEW.postage IN ('none','succeeded','review');
END;

-- Pending action and scanner guards for competing tabs. The original test
-- close trigger releases just the matching reservation.
CREATE TRIGGER IF NOT EXISTS sf_test_no_delivery_after_resolution BEFORE INSERT ON sf_test_delivery_events
WHEN EXISTS(SELECT 1 FROM sf_test_refunds WHERE order_id=NEW.order_id)
  OR EXISTS(SELECT 1 FROM sf_test_cases WHERE order_id=NEW.order_id AND (escalated IS NOT NULL OR decision IS NOT NULL))
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_stop_payout BEFORE INSERT ON sf_test_disbursements
WHEN EXISTS(SELECT 1 FROM sf_test_refunds WHERE order_id=NEW.order_id)
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_freeze_order BEFORE UPDATE OF state ON sf_test_orders
WHEN EXISTS(SELECT 1 FROM sf_test_refunds r WHERE r.order_id=OLD.id
    AND (NEW.state<>'closed' OR r.status<>'succeeded' OR r.postage NOT IN ('none','succeeded','review')))
   OR (NEW.state='closed' AND EXISTS(SELECT 1 FROM sf_test_cases WHERE order_id=OLD.id AND decision IS NULL))
BEGIN SELECT RAISE(IGNORE); END;

CREATE TRIGGER IF NOT EXISTS sf_test_pay_news AFTER UPDATE OF status ON sf_test_disbursements
WHEN NEW.status<>OLD.status AND NEW.status IN ('paid','failed','canceled') BEGIN
    INSERT OR IGNORE INTO sf_test_notices(order_id,event) VALUES(NEW.order_id,'payout_'||NEW.status);
END;
CREATE TRIGGER IF NOT EXISTS sf_test_protect_open_listing BEFORE UPDATE OF buyer ON sf_listings
WHEN OLD.hold_until>unixepoch() AND OLD.buyer IS NOT NEW.buyer AND EXISTS(
    SELECT 1 FROM sf_test_orders WHERE kind='listing' AND ref=OLD.id AND deadline=OLD.hold_until AND state='open')
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_protect_open_offer BEFORE UPDATE OF state ON sf_offers
WHEN OLD.until_time>unixepoch() AND NEW.state<>'accepted' AND EXISTS(
    SELECT 1 FROM sf_test_orders WHERE kind='offer' AND ref=OLD.id AND deadline=OLD.until_time AND state='open')
BEGIN SELECT RAISE(IGNORE); END;
