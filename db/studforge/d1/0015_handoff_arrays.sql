-- SQLite can strip the JSON subtype across a scalar subquery boundary.
-- Reassert both array types before json_set runs the stock indexing triggers.
-- Replace only the legacy dispatch trigger. Existing inventory is untouched.
DROP TRIGGER IF EXISTS sf_handoff;
CREATE TRIGGER sf_handoff AFTER UPDATE OF dispatched ON sf_fulfillment
WHEN OLD.dispatched IS NULL AND NEW.dispatched IS NOT NULL BEGIN
  UPDATE sf_offers SET until_time=NEW.dispatched WHERE id=NEW.offer;
  UPDATE sf_collections SET revision=revision+1,stock=json_set(stock,
    '$.copies',json((SELECT json_group_array(json(j.value)) FROM json_each(stock,'$.copies') j
      WHERE NOT EXISTS (SELECT 1 FROM sf_allocations a
        WHERE a.offer=NEW.offer AND a.item=json_extract(j.value,'$.id')))),
    '$.lots',json((SELECT json_group_array(json(CASE WHEN a.qty IS NULL THEN j.value
        ELSE json_set(j.value,'$.qty',json_extract(j.value,'$.qty')-a.qty) END))
      FROM json_each(stock,'$.lots') j LEFT JOIN sf_allocations a
        ON a.offer=NEW.offer AND a.item=json_extract(j.value,'$.id')
      WHERE json_extract(j.value,'$.qty')>COALESCE(a.qty,0))))
    WHERE owner=(SELECT supplier FROM sf_offers WHERE id=NEW.offer);
  UPDATE sf_bounties SET expires=NEW.dispatched WHERE id=(SELECT bounty FROM sf_offers WHERE id=NEW.offer);
END;
