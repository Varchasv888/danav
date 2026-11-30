BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^manav_tax_test_[a-z0-9_]+$'
     OR current_setting('manav.allow_tax_rehearsal', true) IS DISTINCT FROM 'yes' THEN
    RAISE EXCEPTION 'Use an explicitly opted-in disposable tax migration clone';
  END IF;
END $$;

LOCK TABLE public.items IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE manav_tax_rehearsal.catalogue IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM manav_tax_rehearsal.catalogue AS change
    LEFT JOIN public.items AS item ON (item.id, item.company_id) = (change.item_id, change.company_id)
    WHERE item.id IS NULL OR item.sale_rate IS DISTINCT FROM
      CASE WHEN change.applied THEN change.converted_sale_rate ELSE change.original_sale_rate END
  ) THEN
    RAISE EXCEPTION 'Catalogue drift detected. Existing records were not modified.';
  END IF;
END $$;
UPDATE public.items AS item
SET sale_rate = change.converted_sale_rate
FROM manav_tax_rehearsal.catalogue AS change
WHERE NOT change.applied AND (item.id, item.company_id) = (change.item_id, change.company_id);
UPDATE manav_tax_rehearsal.catalogue SET applied = true WHERE NOT applied;
COMMIT;
