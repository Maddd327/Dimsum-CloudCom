ALTER TABLE voucher_records DROP CONSTRAINT IF EXISTS voucher_records_kind_check;
ALTER TABLE voucher_records ADD CONSTRAINT voucher_records_kind_check
  CHECK(kind IN ('issuances','claims','orders','campaigns','attempts','drafts','audit','limits','batches','sessions','products'));
CREATE INDEX IF NOT EXISTS voucher_activity_owner_lookup ON voucher_records((payload->>'owner'))
  WHERE kind = 'attempts';
INSERT INTO voucher_schema_migrations(version) VALUES(3) ON CONFLICT DO NOTHING;
