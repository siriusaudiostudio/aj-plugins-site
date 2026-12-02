-- AJ-2A orders are isolated from existing Organizer purchases.
CREATE TABLE IF NOT EXISTS aj2a_orders (
  id TEXT PRIMARY KEY,
  access_hash TEXT NOT NULL UNIQUE,
  buyer_name TEXT NOT NULL,
  buyer_email TEXT NOT NULL,
  payment_id TEXT UNIQUE,
  machine TEXT,
  second_machine TEXT
);

-- Apply once to each Organizer D1 database before enabling email delivery.
CREATE TABLE IF NOT EXISTS aj2a_delivery (
  order_id TEXT PRIMARY KEY REFERENCES aj2a_orders(id),
  access_hash TEXT NOT NULL UNIQUE,
  token_box TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent')),
  lease_until INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  provider_id TEXT,
  last_error TEXT,
  sent_at TEXT
);

-- Additive migration; existing activation codes and machine assignments stay valid.
CREATE TABLE IF NOT EXISTS aj2a_recovery_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS aj2a_orders_email ON aj2a_orders(lower(buyer_email));
CREATE TABLE IF NOT EXISTS aj2a_email_status (
  order_id TEXT PRIMARY KEY,
  provider_id TEXT,
  state TEXT NOT NULL,
  checked_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS aj2a_access_blocks (
  order_id TEXT PRIMARY KEY REFERENCES aj2a_orders(id),
  reason TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS aj2a_metric_events (
  kind TEXT NOT NULL CHECK(kind IN ('sale', 'refund', 'download')),
  event_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  PRIMARY KEY(kind, event_id)
);
CREATE INDEX IF NOT EXISTS aj2a_metric_period ON aj2a_metric_events(kind, occurred_at);

-- Older refunds have the timestamp of their last recorded notification.
INSERT OR IGNORE INTO aj2a_metric_events(kind, event_id, occurred_at)
SELECT 'refund', order_id, updated_at FROM aj2a_access_blocks WHERE reason = 'refunded';

CREATE TRIGGER IF NOT EXISTS aj2a_metric_sale
AFTER UPDATE OF payment_id ON aj2a_orders
WHEN OLD.payment_id IS NULL AND NEW.payment_id IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO aj2a_metric_events VALUES ('sale', NEW.id, strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;

CREATE TRIGGER IF NOT EXISTS aj2a_metric_refund_insert
AFTER INSERT ON aj2a_access_blocks WHEN NEW.reason = 'refunded'
BEGIN
  INSERT OR IGNORE INTO aj2a_metric_events VALUES ('refund', NEW.order_id, NEW.updated_at);
END;

CREATE TRIGGER IF NOT EXISTS aj2a_metric_refund_update
AFTER UPDATE ON aj2a_access_blocks WHEN NEW.reason = 'refunded'
BEGIN
  INSERT OR IGNORE INTO aj2a_metric_events VALUES ('refund', NEW.order_id, NEW.updated_at);
END;
