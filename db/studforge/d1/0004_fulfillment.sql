-- The offer keeps its current terms. Only the recipient can propose the next
-- revision, and acceptance compares the revision the recipient actually saw.
CREATE TABLE IF NOT EXISTS sf_counters (
  offer TEXT NOT NULL REFERENCES sf_offers(id) ON DELETE CASCADE,
  round INTEGER NOT NULL CHECK(round BETWEEN 1 AND 12),
  previous_cents INTEGER NOT NULL, previous_delivery TEXT NOT NULL,
  cents INTEGER NOT NULL CHECK(cents BETWEEN 1 AND 999999999),
  delivery TEXT NOT NULL CHECK(delivery IN ('pickup','ship')),
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(offer,round)
);
CREATE TRIGGER IF NOT EXISTS sf_apply_counter AFTER INSERT ON sf_counters BEGIN
  UPDATE sf_offers SET cents=NEW.cents,delivery=NEW.delivery WHERE id=NEW.offer;
END;

CREATE TABLE IF NOT EXISTS sf_fulfillment (
  offer TEXT PRIMARY KEY REFERENCES sf_offers(id) ON DELETE CASCADE,
  accepted INTEGER, packed INTEGER, dispatched INTEGER, received INTEGER,
  carrier TEXT, tracking TEXT,
  CHECK(dispatched IS NULL OR packed IS NOT NULL),
  CHECK(received IS NULL OR dispatched IS NOT NULL)
);
-- Old reservations have no recorded acceptance timestamp.
INSERT OR IGNORE INTO sf_fulfillment(offer)
  SELECT id FROM sf_offers WHERE state='accepted' AND until_time>unixepoch();
CREATE TRIGGER IF NOT EXISTS sf_start_fulfillment AFTER UPDATE OF state ON sf_offers
WHEN NEW.state='accepted' BEGIN
  INSERT INTO sf_fulfillment(offer,accepted) VALUES(NEW.id,unixepoch());
END;

-- Retain private handoff records for 90 days. A packed order may outlive
-- the public bounty. Expired unshipped reservations remain self-releasing.
DROP TRIGGER IF EXISTS sf_reap_requests;
CREATE TRIGGER sf_reap_requests AFTER INSERT ON sf_bounties BEGIN
  DELETE FROM sf_bounties WHERE expires<=unixepoch()
    AND NOT EXISTS (SELECT 1 FROM sf_offers o LEFT JOIN sf_fulfillment f ON f.offer=o.id
      WHERE o.bounty=sf_bounties.id AND (o.until_time>unixepoch() OR COALESCE(f.received,f.dispatched)>unixepoch()-7776000));
END;
CREATE TRIGGER IF NOT EXISTS sf_pack_hold AFTER UPDATE OF packed ON sf_fulfillment
WHEN OLD.packed IS NULL AND NEW.packed IS NOT NULL BEGIN
  UPDATE sf_offers SET until_time=NEW.packed+604800 WHERE id=NEW.offer;
END;

-- One supplier-confirmed handoff ends the hold, removes exactly the allocated
-- stock, and retires the public request. Stock/listing conflicts roll back all
-- three changes, including the dispatch record. Preserve all unrelated rows.
CREATE TRIGGER IF NOT EXISTS sf_handoff AFTER UPDATE OF dispatched ON sf_fulfillment
WHEN OLD.dispatched IS NULL AND NEW.dispatched IS NOT NULL BEGIN
  UPDATE sf_offers SET until_time=NEW.dispatched WHERE id=NEW.offer;
  UPDATE sf_collections SET revision=revision+1,stock=json_set(stock,
    '$.copies',(SELECT json_group_array(json(j.value)) FROM json_each(stock,'$.copies') j
      WHERE NOT EXISTS (SELECT 1 FROM sf_allocations a
        WHERE a.offer=NEW.offer AND a.item=json_extract(j.value,'$.id'))),
    '$.lots',(SELECT json_group_array(json(CASE WHEN a.qty IS NULL THEN j.value
        ELSE json_set(j.value,'$.qty',json_extract(j.value,'$.qty')-a.qty) END))
      FROM json_each(stock,'$.lots') j LEFT JOIN sf_allocations a
        ON a.offer=NEW.offer AND a.item=json_extract(j.value,'$.id')
      WHERE json_extract(j.value,'$.qty')>COALESCE(a.qty,0)))
    WHERE owner=(SELECT supplier FROM sf_offers WHERE id=NEW.offer);
  UPDATE sf_bounties SET expires=NEW.dispatched WHERE id=(SELECT bounty FROM sf_offers WHERE id=NEW.offer);
END;
