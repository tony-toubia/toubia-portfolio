-- Only on the isolated test database, after 0005. Keep provider references
-- separate from signed label links, which the seller can refresh at any time.
CREATE TABLE IF NOT EXISTS sf_test_disbursements (
  order_id TEXT PRIMARY KEY REFERENCES sf_test_orders(id),
  recipient TEXT NOT NULL REFERENCES sf_test_sellers(account),
  charge TEXT NOT NULL UNIQUE,
  amount INTEGER NOT NULL CHECK(amount>0),
  transfer TEXT UNIQUE,
  payout TEXT UNIQUE,
  status TEXT NOT NULL CHECK(status IN ('initiated','transferred','pending','in_transit','paid','failed','canceled')),
  created INTEGER NOT NULL DEFAULT(unixepoch()),
  CHECK(transfer IS NOT NULL OR status='initiated'),
  CHECK((payout IS NULL)=(status IN ('initiated','transferred')))
);
