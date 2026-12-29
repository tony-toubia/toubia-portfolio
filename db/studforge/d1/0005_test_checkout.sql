-- Apply after 0004 on a dedicated test database. No live payment or postage state.
CREATE TABLE IF NOT EXISTS sf_test_sellers (
  seller TEXT PRIMARY KEY REFERENCES sf_accounts(id),
  account TEXT NOT NULL UNIQUE
);

-- Derive participants and item price from the reservation. A pre-Sprint 6
-- delivered total can never acquire an additional shipping charge.
CREATE VIEW IF NOT EXISTS sf_test_holds AS
  SELECT 'listing' AS kind,l.id AS ref,l.buyer,l.seller,l.hold_until AS deadline,
         json_extract(l.preview,'$.details.cents') AS cents,l.preview
    FROM sf_listings l WHERE l.withdrawn IS NULL AND l.expires>unixepoch()
      AND l.hold_until>unixepoch() AND json_extract(l.preview,'$.details.priceBasis')='items'
      AND json_extract(l.preview,'$.details.delivery')='ship'
  UNION ALL
  SELECT 'offer',o.id,b.requester,o.supplier,o.until_time,o.cents,b.preview
    FROM sf_offers o JOIN sf_bounties b ON b.id=o.bounty
    WHERE o.state='accepted' AND o.delivery='ship' AND o.until_time>unixepoch()
      AND json_extract(b.preview,'$.details.priceBasis')='items';

CREATE TABLE IF NOT EXISTS sf_test_orders (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('listing','offer')), ref TEXT NOT NULL,
  buyer TEXT NOT NULL REFERENCES sf_accounts(id), seller TEXT NOT NULL REFERENCES sf_accounts(id),
  mode TEXT NOT NULL CHECK(mode IN ('simulate','sandbox')),
  deadline INTEGER NOT NULL, created INTEGER NOT NULL DEFAULT (unixepoch()),
  state TEXT NOT NULL CHECK(state IN ('estimate','quoted','open','paid','issuing','label','review','closed','void')),
  quote TEXT NOT NULL CHECK(json_valid(quote) AND json_extract(quote,'$.currency')='usd'),
  session TEXT UNIQUE, paid INTEGER, label TEXT CHECK(label IS NULL OR json_valid(label)),
  CHECK(buyer<>seller)
);
CREATE UNIQUE INDEX IF NOT EXISTS sf_test_one_order ON sf_test_orders(kind,ref,deadline)
  WHERE state NOT IN ('closed','void');
CREATE INDEX IF NOT EXISTS sf_test_orders_buyer ON sf_test_orders(buyer,created);
CREATE INDEX IF NOT EXISTS sf_test_orders_seller ON sf_test_orders(seller,created);

-- Invalidate the previous quote even if the buyer re-reserves in the same second.
CREATE TRIGGER IF NOT EXISTS sf_test_listing_release AFTER UPDATE OF buyer,hold_until ON sf_listings
WHEN OLD.buyer IS NOT NULL AND (OLD.buyer IS NOT NEW.buyer OR OLD.hold_until IS NOT NEW.hold_until) BEGIN
  UPDATE sf_test_orders SET state='void' WHERE kind='listing' AND ref=OLD.id
    AND deadline=OLD.hold_until AND state IN ('estimate','quoted','open');
END;
CREATE TRIGGER IF NOT EXISTS sf_test_offer_release AFTER UPDATE OF state ON sf_offers
WHEN OLD.state='accepted' AND NEW.state<>'accepted' BEGIN
  UPDATE sf_test_orders SET state='void' WHERE kind='offer' AND ref=OLD.id AND state IN ('estimate','quoted','open');
END;

-- Approved test payment extends the exact reservation, atomically. No stock
-- deduction, physical shipment, inventory receipt or transfer happens in a test.
CREATE TRIGGER IF NOT EXISTS sf_test_payment AFTER UPDATE OF state ON sf_test_orders
WHEN NEW.state='paid' AND OLD.state='open' BEGIN
  UPDATE sf_listings SET hold_until=NEW.deadline,expires=MAX(expires,NEW.deadline)
    WHERE NEW.kind='listing' AND id=NEW.ref AND buyer=NEW.buyer AND hold_until=OLD.deadline;
  UPDATE sf_offers SET until_time=NEW.deadline
    WHERE NEW.kind='offer' AND id=NEW.ref AND until_time=OLD.deadline;
END;
CREATE TRIGGER IF NOT EXISTS sf_test_close AFTER UPDATE OF state ON sf_test_orders
WHEN NEW.state='closed' BEGIN
  UPDATE sf_listings SET buyer=NULL,hold_until=NULL
    WHERE NEW.kind='listing' AND id=NEW.ref AND buyer=NEW.buyer AND hold_until=NEW.deadline;
  UPDATE sf_offers SET state='released',until_time=NULL
    WHERE NEW.kind='offer' AND id=NEW.ref AND until_time=NEW.deadline;
END;

-- A stale tab or cached client cannot release a paid order early.
CREATE TRIGGER IF NOT EXISTS sf_test_guard_listing BEFORE UPDATE OF buyer,hold_until ON sf_listings
WHEN OLD.hold_until>unixepoch() AND NEW.buyer IS NOT OLD.buyer AND EXISTS (
  SELECT 1 FROM sf_test_orders WHERE kind='listing' AND ref=OLD.id AND deadline=OLD.hold_until
    AND state IN ('paid','issuing','label','review')
) BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_guard_offer BEFORE UPDATE OF state ON sf_offers
WHEN OLD.until_time>unixepoch() AND NEW.state<>'accepted' AND EXISTS (
  SELECT 1 FROM sf_test_orders WHERE kind='offer' AND ref=OLD.id AND deadline=OLD.until_time
    AND state IN ('paid','issuing','label','review')
) BEGIN SELECT RAISE(IGNORE); END;
