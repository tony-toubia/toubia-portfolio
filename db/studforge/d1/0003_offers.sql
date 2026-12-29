-- Apply after 0002_bounties. Pending proposals are immutable quotes, not stock locks.
CREATE TABLE IF NOT EXISTS sf_offers (
  id TEXT PRIMARY KEY, bounty TEXT NOT NULL REFERENCES sf_bounties(id) ON DELETE CASCADE,
  supplier TEXT NOT NULL REFERENCES sf_accounts(id) ON DELETE CASCADE,
  cents INTEGER NOT NULL CHECK(cents BETWEEN 1 AND 999999999),
  delivery TEXT NOT NULL CHECK(delivery IN ('pickup','ship')),
  picks TEXT NOT NULL CHECK(json_valid(picks) AND json_array_length(picks)>0),
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','accepted','released','withdrawn','declined')),
  until_time INTEGER, CHECK((state='accepted')=(until_time IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS sf_open_offer ON sf_offers(bounty,supplier) WHERE state='pending';
CREATE INDEX IF NOT EXISTS sf_offer_bounty ON sf_offers(bounty,state,until_time);
CREATE INDEX IF NOT EXISTS sf_offer_sent ON sf_offers(supplier,created DESC,id DESC);

-- Index accepted picks by stock row. A single conditional acceptance writes the
-- whole bundle or none of it. Expiration takes effect without a scheduled job.
CREATE TABLE IF NOT EXISTS sf_allocations (
  offer TEXT NOT NULL REFERENCES sf_offers(id) ON DELETE CASCADE,
  supplier TEXT NOT NULL, item TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>0),
  PRIMARY KEY(offer,item)
);
CREATE INDEX IF NOT EXISTS sf_allocated_item ON sf_allocations(supplier,item);
CREATE VIEW IF NOT EXISTS sf_reserved AS
  SELECT a.supplier,a.item,a.qty,o.until_time FROM sf_allocations a
  JOIN sf_offers o ON o.id=a.offer WHERE o.until_time>unixepoch();
CREATE TRIGGER IF NOT EXISTS sf_allocate_offer AFTER UPDATE OF state ON sf_offers
WHEN NEW.state='accepted' BEGIN
  INSERT INTO sf_allocations(offer,supplier,item,qty)
    SELECT NEW.id,NEW.supplier,json_extract(value,'$.item'),json_extract(value,'$.qty')
    FROM json_each(NEW.picks);
END;

-- sf_index_collection also runs on undo, restores and bulk moves. Abort the
-- parent collection write if any reserved quantity would be lost or repurposed.
CREATE TRIGGER IF NOT EXISTS sf_protect_reserved_delete BEFORE DELETE ON sf_stock
WHEN EXISTS (SELECT 1 FROM sf_reserved WHERE supplier=OLD.owner AND item=OLD.item)
BEGIN
  SELECT RAISE(ABORT,'bounty stock is locked');
END;
CREATE TRIGGER IF NOT EXISTS sf_protect_reserved_edit BEFORE UPDATE ON sf_stock
WHEN EXISTS (SELECT 1 FROM sf_reserved WHERE supplier=OLD.owner AND item=OLD.item)
  AND (OLD.kind='copy' OR NEW.kind<>OLD.kind
    OR json_extract(NEW.record,'$.key') IS NOT json_extract(OLD.record,'$.key')
    OR json_extract(NEW.record,'$.condition') IS NOT json_extract(OLD.record,'$.condition')
    OR json_extract(NEW.record,'$.qty')-NEW.available <
      (SELECT SUM(qty) FROM sf_reserved WHERE supplier=OLD.owner AND item=OLD.item))
BEGIN
  SELECT RAISE(ABORT,'bounty stock is locked');
END;
