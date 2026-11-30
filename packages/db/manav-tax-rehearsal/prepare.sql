BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^manav_tax_test_[a-z0-9_]+$'
     OR current_setting('manav.allow_tax_rehearsal', true) IS DISTINCT FROM 'yes' THEN
    RAISE EXCEPTION 'Use an explicitly opted-in disposable tax migration clone';
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS manav_tax_rehearsal;
CREATE TABLE IF NOT EXISTS manav_tax_rehearsal.catalogue (
  item_id uuid PRIMARY KEY,
  company_id uuid NOT NULL,
  original_sale_rate numeric(18,4) NOT NULL CHECK (original_sale_rate >= 0),
  effective_rate numeric(12,4) NOT NULL CHECK (effective_rate >= 0),
  converted_sale_rate numeric(18,4) GENERATED ALWAYS AS (
    round(original_sale_rate * 100 / (100 + effective_rate), 4)
  ) STORED,
  assessed_on date NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) > 0),
  applied boolean NOT NULL DEFAULT false
);
REVOKE ALL ON SCHEMA manav_tax_rehearsal FROM PUBLIC;
COMMIT;
