-- Preview and local simulation only, after 0006. Each milestone can happen once.
-- Both order roles share this history. Never store raw carrier data or addresses.
CREATE TABLE IF NOT EXISTS sf_test_delivery_events (
    order_id TEXT NOT NULL REFERENCES sf_test_orders(id),
    event TEXT NOT NULL CHECK(event IN ('transit','delivered','issue','accepted')),
    source TEXT NOT NULL CHECK(source IN ('simulate','shippo','buyer')),
    reason TEXT NOT NULL DEFAULT '',
    recorded INTEGER NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (order_id,event),
    CHECK((event IN ('transit','delivered')) = (source IN ('simulate','shippo'))),
    CHECK((event='issue' AND reason IN ('missing','damaged','wrong','not_received'))
       OR (event<>'issue' AND reason=''))
);

-- Keep the buyer's original issue on file after they resolve it.
CREATE VIEW IF NOT EXISTS sf_test_delivery AS
  SELECT t.id AS order_id, tr.recorded AS transit_at, de.recorded AS delivered_at,
         i.recorded AS issue_at, i.reason AS issue_reason, ac.recorded AS accepted_at
  FROM sf_test_orders t
  LEFT JOIN sf_test_delivery_events tr ON tr.order_id=t.id AND tr.event='transit'
  LEFT JOIN sf_test_delivery_events de ON de.order_id=t.id AND de.event='delivered'
  LEFT JOIN sf_test_delivery_events i ON i.order_id=t.id AND i.event='issue'
  LEFT JOIN sf_test_delivery_events ac ON ac.order_id=t.id AND ac.event='accepted';
