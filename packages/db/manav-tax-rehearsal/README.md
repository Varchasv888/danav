# Tax cutover rehearsal

These scripts implement one reversible part of the proposed cutover, the explicitly assessed sale-rate transformation on catalogue items. They run outside the production migration chain and require an opt-in on a disposable database named `manav_tax_test_<id>`.

1. Restore a verified synthetic dump into a new rehearsal database.
2. As that database owner, set `PGOPTIONS=-c manav.allow_tax_rehearsal=yes` for the rehearsal process. Run `psql -v ON_ERROR_STOP=1 -f prepare.sql`.
3. Load owner-reviewed item IDs, company IDs, original sale rates, certified effective inclusive rates, assessment dates and reasons into `manav_tax_rehearsal.catalogue`. Review applicable quantity breakpoints, surcharges and branch overrides separately. Leave exclusive items out.
4. Run `apply-prices.sql` with `ON_ERROR_STOP`, verify the expected prices and rerun to check idempotency. Run `revert-prices.sql` and compare to the starting snapshot. Both paths refuse a conflicting price edit.

The shipped ERP still uses the original schema and tax behavior. A fresh tax-free schema, active billing integration, branch and price-list conversion, historic document adaptation, and the Flutter protocol cutover are pending.
