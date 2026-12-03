CREATE TABLE IF NOT EXISTS customer_logins (
  digest TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS customer_logins_expiry ON customer_logins(expires);
CREATE TABLE IF NOT EXISTS customer_sessions (
  digest TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS customer_sessions_expiry ON customer_sessions(expires);
CREATE INDEX IF NOT EXISTS organizer_account_email ON organizer_orders(lower(trim(buyer_email))) WHERE payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS aj2a_account_email ON aj2a_orders(lower(trim(buyer_email))) WHERE payment_id IS NOT NULL;
