-- Dedicated test DB only. Allow a single recovery against an original test
-- transfer. An uncertain provider outcome stays claimed until checked.
CREATE TABLE IF NOT EXISTS sf_test_recovery (
    order_id TEXT PRIMARY KEY REFERENCES sf_test_disbursements(order_id),
    ticket TEXT NOT NULL UNIQUE REFERENCES sf_test_support(id),
    operator TEXT NOT NULL REFERENCES sf_accounts(id),
    started INTEGER NOT NULL DEFAULT(unixepoch()),
    reversal TEXT UNIQUE, amount INTEGER NOT NULL CHECK(amount>0), confirmed INTEGER,
    CHECK((reversal IS NULL)=(confirmed IS NULL))
);
CREATE TRIGGER IF NOT EXISTS sf_test_recovery_lock BEFORE UPDATE ON sf_test_support
WHEN EXISTS(SELECT 1 FROM sf_test_recovery r WHERE r.ticket=OLD.id AND r.confirmed IS NULL)
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS sf_test_recovery_started AFTER INSERT ON sf_test_recovery BEGIN
    INSERT OR IGNORE INTO sf_test_notices(order_id,event) VALUES(NEW.order_id,'payout_recovery_review');
    INSERT INTO sf_test_support_log(ticket,revision,actor,event,recorded)
        VALUES(NEW.ticket,-2,NEW.operator,'checkingRecovery',NEW.started);
END;
CREATE TRIGGER IF NOT EXISTS sf_test_recovery_finished AFTER UPDATE OF confirmed ON sf_test_recovery
WHEN OLD.confirmed IS NULL AND NEW.confirmed IS NOT NULL BEGIN
    UPDATE sf_test_support SET event='recovered',updated=NEW.confirmed,revision=revision+1,actor=NEW.operator
        WHERE id=NEW.ticket;
    INSERT OR IGNORE INTO sf_test_notices(order_id,event) VALUES(NEW.order_id,'payout_recovered');
END;
