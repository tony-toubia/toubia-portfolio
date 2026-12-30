-- Test database only. Snapshot the seller allocation while the hold is valid.
-- No bin names, collection records, contact details or provider references.
CREATE TABLE IF NOT EXISTS sf_test_picks (
    order_id TEXT NOT NULL REFERENCES sf_test_receipts(order_id),
    item TEXT NOT NULL,
    part TEXT, grade TEXT,
    opening INTEGER NOT NULL CHECK(opening>0),
    qty INTEGER NOT NULL CHECK(qty>0),
    PRIMARY KEY(order_id,item)
);
CREATE TRIGGER IF NOT EXISTS sf_test_capture_picks AFTER INSERT ON sf_test_receipts BEGIN
    INSERT INTO sf_test_picks(order_id,item,part,grade,opening,qty)
        SELECT t.id,s.item,json_extract(s.record,'$.key'),json_extract(s.record,'$.condition'),
               CASE s.kind WHEN 'copy' THEN 1 ELSE json_extract(s.record,'$.qty') END,l.quantity
        FROM sf_test_orders t JOIN sf_listings l ON t.kind='listing' AND l.id=t.ref AND l.seller=t.seller
        JOIN sf_stock s ON s.owner=t.seller AND s.item=l.item WHERE t.id=NEW.order_id;
    INSERT INTO sf_test_picks(order_id,item,part,grade,opening,qty)
        SELECT t.id,s.item,json_extract(s.record,'$.key'),json_extract(s.record,'$.condition'),
               CASE s.kind WHEN 'copy' THEN 1 ELSE json_extract(s.record,'$.qty') END,SUM(json_extract(p.value,'$.qty'))
        FROM sf_test_orders t JOIN sf_offers o ON t.kind='offer' AND o.id=t.ref AND o.supplier=t.seller
        JOIN json_each(o.picks) p JOIN sf_stock s ON s.owner=t.seller AND s.item=json_extract(p.value,'$.item')
        WHERE t.id=NEW.order_id GROUP BY t.id,s.item;
END;

-- Only the owner can opt into a rehearsal. All lines commit together.
-- One version per member and mode prevents stale, competing orders from
-- spending the same disposable stock. Keep undo in the same audit trail.
CREATE TABLE IF NOT EXISTS sf_test_stock_log (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    owner TEXT NOT NULL REFERENCES sf_accounts(id), mode TEXT NOT NULL CHECK(mode IN ('simulate','sandbox')),
    order_id TEXT NOT NULL REFERENCES sf_test_moves(order_id),
    command TEXT NOT NULL CHECK(command IN ('apply','undo')),
    previous INTEGER NOT NULL, recorded INTEGER NOT NULL DEFAULT(unixepoch()),
    UNIQUE(owner,mode,previous)
);
CREATE INDEX IF NOT EXISTS sf_test_stock_order ON sf_test_stock_log(order_id,owner,seq);
CREATE TABLE IF NOT EXISTS sf_test_stock_lines (
    seq INTEGER NOT NULL REFERENCES sf_test_stock_log(seq),
    sku TEXT NOT NULL, balance INTEGER NOT NULL CHECK(balance>=0),
    delta INTEGER NOT NULL CHECK(delta<>0),
    PRIMARY KEY(seq,sku)
);
CREATE INDEX IF NOT EXISTS sf_test_stock_item ON sf_test_stock_lines(sku,seq);

-- Each purchased kit stays together, including the omissions on its receipt.
-- Loose purchases pool by catalogue key and condition. Seller quantities come
-- from the original lots, even if a member later edits their collection.
CREATE VIEW IF NOT EXISTS sf_test_stock_plan AS
    SELECT t.id AS order_id,t.seller AS owner,t.mode,'out:'||p.item AS sku,p.opening,-p.qty AS amount,
           json_extract(r.contents,'$.kind') AS kind,p.part,p.grade
    FROM sf_test_orders t JOIN sf_test_picks p ON p.order_id=t.id JOIN sf_test_receipts r ON r.order_id=t.id
    UNION ALL
    SELECT t.id,t.buyer,t.mode,'kit:'||t.id,0,1,'kit',NULL,NULL
    FROM sf_test_orders t JOIN sf_test_receipts r ON r.order_id=t.id
    WHERE json_extract(r.contents,'$.kind')='kit'
    UNION ALL
    SELECT t.id,t.buyer,t.mode,'in:'||json_array(json_extract(p.value,'$.key'),json_extract(p.value,'$.condition')),
           0,json_extract(p.value,'$.qty'),'parts',json_extract(p.value,'$.key'),json_extract(p.value,'$.condition')
    FROM sf_test_orders t JOIN sf_test_receipts r ON r.order_id=t.id JOIN json_each(r.contents,'$.lines') p
    WHERE json_extract(r.contents,'$.kind')='parts';

CREATE VIEW IF NOT EXISTS sf_test_stock_preview AS
    SELECT p.*,COALESCE((SELECT l.balance FROM sf_test_stock_lines l JOIN sf_test_stock_log g ON g.seq=l.seq
        WHERE l.sku=p.sku AND g.owner=p.owner AND g.mode=p.mode ORDER BY l.seq DESC LIMIT 1),p.opening) AS current_qty
    FROM sf_test_stock_plan p;

CREATE TRIGGER IF NOT EXISTS sf_test_stock_post AFTER INSERT ON sf_test_stock_log BEGIN
    INSERT INTO sf_test_stock_lines(seq,sku,balance,delta)
        SELECT NEW.seq,sku,current_qty+amount*i,amount*i FROM sf_test_stock_preview
        CROSS JOIN (SELECT CASE NEW.command WHEN 'apply' THEN 1 ELSE -1 END AS i)
        WHERE order_id=NEW.order_id AND owner=NEW.owner AND mode=NEW.mode;
END;
