-- StudForge D1 pilot. All access goes through the server, scoped to the verified account.
CREATE TABLE IF NOT EXISTS sf_accounts (
  id TEXT PRIMARY KEY, origin TEXT NOT NULL, credential TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL, counter INTEGER NOT NULL, created INTEGER DEFAULT (unixepoch())
);
CREATE TABLE IF NOT EXISTS sf_challenges (
  token_hash TEXT PRIMARY KEY, origin TEXT NOT NULL, purpose TEXT NOT NULL,
  owner TEXT NOT NULL, challenge TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sf_challenge_expiry ON sf_challenges(expires);
CREATE TABLE IF NOT EXISTS sf_sessions (
  token_hash TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES sf_accounts(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sf_session_expiry ON sf_sessions(expires);

-- Keep the existing backup format for round trips. A single conditional write updates
-- both it and its stock records. Only changed copies/lots cost additional row writes.
CREATE TABLE IF NOT EXISTS sf_collections (
  owner TEXT PRIMARY KEY REFERENCES sf_accounts(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
  stock TEXT NOT NULL DEFAULT '{"schema":"studforge-collection/1","source":"rebrickable","copies":[],"lots":[]}'
    CHECK(json_valid(stock) AND length(CAST(stock AS BLOB))<=1800000)
);
CREATE TRIGGER IF NOT EXISTS sf_create_collection AFTER INSERT ON sf_accounts BEGIN
  INSERT INTO sf_collections(owner) VALUES (NEW.id);
END;
CREATE TABLE IF NOT EXISTS sf_stock (
  owner TEXT NOT NULL REFERENCES sf_collections(owner) ON DELETE CASCADE,
  item TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('copy','lot')),
  available INTEGER NOT NULL CHECK(available>=0), record TEXT NOT NULL,
  PRIMARY KEY(owner,item)
);
CREATE TABLE IF NOT EXISTS sf_listings (
  id TEXT PRIMARY KEY, seller TEXT NOT NULL REFERENCES sf_accounts(id),
  item TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0),
  preview TEXT NOT NULL CHECK(json_valid(preview)), photo TEXT,
  created INTEGER DEFAULT (unixepoch()), expires INTEGER NOT NULL, withdrawn INTEGER,
  buyer TEXT REFERENCES sf_accounts(id), hold_until INTEGER,
  CHECK(seller<>buyer), CHECK((buyer IS NULL)=(hold_until IS NULL))
);
CREATE INDEX IF NOT EXISTS sf_listing_feed ON sf_listings(created DESC,id DESC) WHERE withdrawn IS NULL;
CREATE INDEX IF NOT EXISTS sf_seller_stock ON sf_listings(seller,item,expires) WHERE withdrawn IS NULL;
CREATE INDEX IF NOT EXISTS sf_buyer_holds ON sf_listings(buyer,hold_until) WHERE buyer IS NOT NULL;

-- A listing offers one whole bundle. Never allow overlapping offers on a source.
-- Expired offers stop blocking stock immediately without requiring a scheduled task.
CREATE TRIGGER IF NOT EXISTS sf_keep_offers BEFORE UPDATE ON sf_collections BEGIN
  SELECT CASE WHEN NEW.revision<>OLD.revision+1 OR NEW.owner<>OLD.owner
    THEN RAISE(ABORT,'invalid revision') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM sf_listings l JOIN sf_stock s ON s.owner=l.seller AND s.item=l.item
    WHERE l.seller=OLD.owner AND l.withdrawn IS NULL AND l.expires>unixepoch()
      AND NOT EXISTS (SELECT 1 FROM json_each(NEW.stock, CASE s.kind WHEN 'copy' THEN '$.copies' ELSE '$.lots' END) j
        WHERE j.value=s.record)
  ) THEN RAISE(ABORT,'listed stock is locked') END;
END;
CREATE TRIGGER IF NOT EXISTS sf_index_collection AFTER UPDATE ON sf_collections BEGIN
  DELETE FROM sf_stock WHERE owner=NEW.owner AND item NOT IN (
    SELECT json_extract(value,'$.id') FROM json_each(NEW.stock,'$.copies')
    UNION ALL SELECT json_extract(value,'$.id') FROM json_each(NEW.stock,'$.lots')
  );
  INSERT INTO sf_stock(owner,item,kind,available,record)
    SELECT NEW.owner,json_extract(value,'$.id'),kind,json_extract(value,'$.sale'),value
    FROM (SELECT 'copy' kind,value FROM json_each(NEW.stock,'$.copies')
          UNION ALL SELECT 'lot',value FROM json_each(NEW.stock,'$.lots')) incoming
    WHERE NOT EXISTS (SELECT 1 FROM sf_stock s WHERE s.owner=NEW.owner
      AND s.item=json_extract(incoming.value,'$.id') AND s.record=incoming.value AND s.kind=incoming.kind)
    ON CONFLICT(owner,item) DO UPDATE SET kind=excluded.kind, available=excluded.available, record=excluded.record;
END;
CREATE TRIGGER IF NOT EXISTS sf_reap_challenges AFTER INSERT ON sf_challenges BEGIN
  DELETE FROM sf_challenges WHERE expires<=unixepoch();
END;
CREATE TRIGGER IF NOT EXISTS sf_reap_sessions AFTER INSERT ON sf_sessions BEGIN
  DELETE FROM sf_sessions WHERE expires<=unixepoch();
END;
