-- Additive migration. No payment-proof storage or existing storefront data changes.
CREATE TABLE IF NOT EXISTS voucher_schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS voucher_transaction_guard (id integer PRIMARY KEY CHECK (id = 1));
INSERT INTO voucher_transaction_guard(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS voucher_records (
  kind text NOT NULL CHECK(kind IN ('issuances','claims','orders','campaigns','attempts','drafts','audit','limits','batches','sessions')),
  id text NOT NULL,
  payload jsonb NOT NULL CHECK(jsonb_typeof(payload) = 'object'),
  PRIMARY KEY(kind,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS voucher_unique_ownership ON voucher_records((payload->>'owner'), (payload->>'issuanceId')) WHERE kind = 'claims';
CREATE UNIQUE INDEX IF NOT EXISTS voucher_unique_attempt ON voucher_records((payload->>'owner'), (payload->>'campaignId'), (payload->>'period')) WHERE kind = 'attempts';
CREATE UNIQUE INDEX IF NOT EXISTS voucher_unique_checkout ON voucher_records((payload->>'owner'), (payload->>'key')) WHERE kind = 'orders';
CREATE UNIQUE INDEX IF NOT EXISTS voucher_unique_batch ON voucher_records((payload->>'key')) WHERE kind = 'batches';
CREATE INDEX IF NOT EXISTS voucher_owner_lookup ON voucher_records((payload->>'owner')) WHERE kind IN ('claims','orders');
CREATE INDEX IF NOT EXISTS voucher_code_lookup ON voucher_records((payload->>'code')) WHERE kind = 'issuances';
ALTER TABLE voucher_records DROP CONSTRAINT IF EXISTS voucher_quota_nonnegative;
ALTER TABLE voucher_records ADD CONSTRAINT voucher_quota_nonnegative CHECK(kind <> 'issuances' OR ((payload->>'claimed')::integer >= 0 AND (payload->>'claimed')::integer <= (payload->>'quota')::integer));
INSERT INTO voucher_schema_migrations(version) VALUES(1) ON CONFLICT DO NOTHING;
