-- Dedicated US test DB only. No free-form names or contact data.
CREATE TABLE IF NOT EXISTS sf_test_routes (
    owner TEXT NOT NULL REFERENCES sf_accounts(id), mode TEXT NOT NULL CHECK(mode IN ('simulate','sandbox')),
    place TEXT NOT NULL CHECK(place IN ('default','studio')),
    PRIMARY KEY(owner,mode)
);
CREATE TABLE IF NOT EXISTS sf_test_returns (
    order_id TEXT PRIMARY KEY REFERENCES sf_test_cases(order_id),
    stage TEXT NOT NULL CHECK(stage IN ('requested','approved','issuing','label','transit','failure','returned','delivered','received')),
    requested INTEGER NOT NULL DEFAULT(unixepoch()), approved INTEGER, started INTEGER,
    quote TEXT CHECK(json_valid(quote)), label TEXT CHECK(json_valid(label)),
    issued INTEGER, scanned INTEGER, received INTEGER,
    CHECK(stage IN ('requested','approved','issuing') OR issued IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS sf_test_stock_opt (
    order_id TEXT NOT NULL REFERENCES sf_test_receipts(order_id), owner TEXT NOT NULL REFERENCES sf_accounts(id),
    PRIMARY KEY(order_id,owner)
);
CREATE TRIGGER IF NOT EXISTS sf_test_return_open AFTER INSERT ON sf_test_returns BEGIN
    INSERT INTO sf_test_notices(order_id,event) VALUES(NEW.order_id,'return_requested');
END;
CREATE TRIGGER IF NOT EXISTS sf_test_return_progress AFTER UPDATE OF stage ON sf_test_returns
WHEN NEW.stage<>OLD.stage AND NEW.stage<>'issuing' BEGIN
    INSERT OR IGNORE INTO sf_test_notices(order_id,event) VALUES(NEW.order_id,'return_'||NEW.stage);
    -- Commit the received event and the single full refund claim together.
    UPDATE sf_test_cases SET decision='refund',decided=unixepoch()
        WHERE order_id=NEW.order_id AND NEW.stage='received' AND decision IS NULL AND escalated IS NULL;
END;
-- Never release a disputed shipment while a return is underway. Independent
-- review may still approve a refund, or reject a request before approval.
CREATE TRIGGER IF NOT EXISTS sf_test_return_refund BEFORE INSERT ON sf_test_refunds
WHEN NEW.reason='issue' AND EXISTS(SELECT 1 FROM sf_test_returns WHERE order_id=NEW.order_id AND stage<>'requested')
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_return_accept BEFORE INSERT ON sf_test_delivery_events
WHEN NEW.event='accepted' AND EXISTS(SELECT 1 FROM sf_test_returns WHERE order_id=NEW.order_id)
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_return_no_release BEFORE UPDATE OF decision ON sf_test_cases
WHEN NEW.decision='release' AND EXISTS(SELECT 1 FROM sf_test_returns WHERE order_id=NEW.order_id AND stage<>'requested')
BEGIN SELECT RAISE(IGNORE); END;

-- Successful exchanges can update each member's practice stock independently.
-- Missing allocations and competing claims leave the whole order for manual review.
CREATE TRIGGER IF NOT EXISTS sf_test_auto_stock AFTER INSERT ON sf_test_moves BEGIN
    INSERT INTO sf_test_stock_log(owner,mode,order_id,command,previous)
        SELECT p.owner,p.mode,p.order_id,'apply',COALESCE((SELECT MAX(g.previous)+1
            FROM sf_test_stock_log g WHERE g.owner=p.owner AND g.mode=p.mode),0)
        FROM sf_test_stock_opt a JOIN sf_test_stock_preview p ON p.order_id=a.order_id AND p.owner=a.owner
        JOIN sf_test_orders t ON t.id=p.order_id
        WHERE a.order_id=NEW.order_id AND NOT EXISTS(SELECT 1 FROM sf_test_refunds f WHERE f.order_id=t.id)
        GROUP BY p.owner,p.mode,p.order_id
        HAVING MIN(p.current_qty+p.amount)>=0 AND SUM(p.amount)=
            (CASE WHEN p.owner=t.seller THEN -1 ELSE 1 END)*(CASE WHEN p.kind='kit' THEN 1 ELSE NEW.units END);
END;
CREATE TRIGGER IF NOT EXISTS sf_test_clear_stock_opt AFTER INSERT ON sf_test_refunds BEGIN
    DELETE FROM sf_test_stock_opt WHERE order_id=NEW.order_id;
END;
CREATE TRIGGER IF NOT EXISTS sf_test_return_privacy AFTER UPDATE OF state ON sf_test_orders
WHEN NEW.state IN ('closed','void') BEGIN
    UPDATE sf_test_returns SET label=NULL,quote=NULL WHERE order_id=NEW.id;
END;

-- Require a unique match across both directions, including during inbox processing.
CREATE VIEW IF NOT EXISTS sf_test_parcels AS
    SELECT t.id,t.buyer,t.seller,'out' AS direction,json_extract(t.label,'$.tracking') AS tracking,t.id AS metadata
    FROM sf_test_orders t WHERE t.mode='sandbox' AND t.state='label'
      AND length(json_extract(t.label,'$.transaction'))>0
    UNION ALL
    SELECT t.id,t.buyer,t.seller,'back',json_extract(r.label,'$.tracking'),'return-'||t.id
    FROM sf_test_orders t JOIN sf_test_returns r ON r.order_id=t.id
    WHERE t.mode='sandbox' AND t.state='label' AND length(json_extract(r.label,'$.transaction'))>0;
