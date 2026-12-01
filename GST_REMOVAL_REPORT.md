# Manav GST and tax removal scope

**Status:** Manav will start with a new business and a new database. First-run setup and Standalone POS now have tax-free paths. Full tax removal, a clean schema, and Flutter support remain pending.

## The tax decision

Remove all tax features, including GST, TDS/TCS, payroll tax withholding and tax depreciation. Preserve ordinary billing, payroll, non-tax deductions and accounting depreciation. The release scope assumes a fresh business with prices entered directly in Manav and no imported data.

| Boundary | Evidence | Why it matters |
|---|---|---|
| Shared invoice pricing | `packages/domain/src/gst.ts:1-126`; `apps/api/src/services/sales.ts:557-608`; `apps/api/src/services/purchasing.ts:96-108,463` | The GST calculator owns quantities, discounts, net amounts and rounding as well as GST. Deleting it outright changes ordinary billing and GL postings. Extract the common money logic before deleting the GST portions. |
| POS and receipts | `packages/domain/src/pos.ts:21-81`; `packages/domain/src/receiptprint.ts:13-39`; `apps/varchasv/lib/domain/pos.dart:35-128` | Inclusive prices, scheme discounts, returns, rounding and thermal totals share GST-shaped inputs. Run tax-free price, discount, and refund regression tests for new transactions. |
| Separate Indian income-tax features | `apps/api/src/services/tds.ts:28-61,89-117`; `apps/api/src/routes/tds.ts:73-130`; `apps/api/src/services/commission.ts:142-166`; `apps/web/app/(app)/assets/income-tax/page.tsx` | TDS, TCS, payroll withholding/Form 16 and tax depreciation are separate from GST. Shared words such as “taxable” and shared posting inputs can make broad removal erase these features. |
| Historic accounting and trade fields | `apps/api/src/services/exports.ts:17-38,115-126,190-207`; `apps/api/src/services/analytics.ts:18-45` | GST exports and generic trade or reporting data coexist. Preserve trading, customs or shipping metadata where independently used. Separate legacy monetary values before changing report measures. |

New bills use `subtotal − discounts + rounding` at the existing currency precision. Enter the amount to charge directly. A price entered as 118.00 starts at 118.00 before discounts and rounding.

## Affected layers

[CHANGE_SCOPE_INVENTORY.tsv](CHANGE_SCOPE_INVENTORY.tsv) is the case-insensitive source and path inventory by file, including GST terms, broader money and tax terms, and legacy branding. Its line counts include generated snapshots. Whole-word matches such as `SAC` and `ITC` can require review. Indirect dependencies and binary assets need separate review.

| Area | Removal and preservation scope | Failure if removed in isolation |
|---|---|---|
| Next.js navigation and routes | `apps/web/app/(app)/gst/`, `settings/gst`, the GST journal and GST rate reports, GST calculators, e-invoice and e-way bill print routes, search labels, launch tiles, settings registry, menu visibility, feature permissions, validation messages and deep links. | Links and bookmarks break, inaccessible routes leak into search or permissions, and shared forms can still request old endpoints. |
| Transaction views | Sales orders, quotes, invoices, deliveries, credit notes, POS bills, POS returns and exchanges, purchase orders, receipts, supplier bills, returns and debit notes, expenses, assets, product masters, style grids, barcode and inventory import. Remove GSTIN/HSN/SAC, tax slab and treatment selectors, place of supply, reverse charge, input credit and tax head columns. Review contact and address state fields separately. | Drafts, imports, returns and cross-document conversions reject old shapes or lose non-GST metadata. |
| Reporting and exports | Dashboards, account books, daily sales, gross profit, ageing, inventory/stock value, BI, assistant tool definitions, staff commission, consignment, reports, CSV/Excel/PDF and scheduled deliveries. Replace GST-derived net amounts with ordinary net bases. Remove GST-return, rate, filing, reconciliation and tax-credit outputs. | Historical totals or stock valuations change, report presets fail, and scheduled reports refer to missing dimensions. |
| Printed and emailed documents | Shared thermal template `packages/domain/src/receiptprint.ts`, web print routes and shared/Flutter receipt components. Remove GST lines and identifiers in A4, 58/80 mm thermal, PDF, email, previews, shared public links, and snippets. Preserve receipt/invoice numbers, discounts, payment and rounding. | Printed totals disagree with the ledger, columns are displaced, or old snapshots expose removed labels. |
| Fastify routes and services | `apps/api/src/routes/gst.ts` and GST-linked routes, GSP integration, e-invoice/eway, GSTR ingestion/amendments, settings and exports, and shared validators/services for sales, POS, purchasing, expenses, inventory, business seed, reporting, sharing, backups and sync. Remove disabled route registrations, jobs, credentials/config, and catalogue exports as appropriate. | Clients and jobs hit missing handlers, source data can outlive its schema, and write operations or posting silently change. |
| TS domain | GST rules and filings modules, POS, posting, payroll/non-GST tax, receipt formatting, accounts, role permissions, preferences, import and cross-language fixtures. Keep decimal policies, balanced journal behavior, discounts, and rounding. | React previews, API, and offline operations can compute different prices or GL amounts. |
| Postgres | `packages/db/src/schema.ts`, SQL migrations, snapshots, `all-migrations.sql`, views/SQL, RLS, enums, columns, indexes, permissions, seed ledger keys, role/report presets and payloads. Strip obsolete GST dependencies from the clean baseline and retain the applied migration chain for old installs. | Direct column drops can break dependent queries and audit/report history. Rewriting applied migrations breaks upgrade tracking. |
| Main Flutter app | `apps/varchasv/lib/domain/gst.dart`, `domain/pos.dart`, `data/database.dart` and generated Drift files, POS and off-line billing, receipt print, calculator, customer/expenses forms, UI navigation, l10n, outbox and client caches. Regenerate generated code and test upgrades with pending operations. | Older devices can compute or display GST, submit old payloads, expect missing fields on pull, or replay a document with different totals. |
| Secondary Flutter target | `apps/mobile/lib/core/gst.dart`, `core/invoice.dart`, invoice screen, tests and shared fixtures. Confirm its release status before pruning a distributable. | Old UI or tests still ship GST and arithmetic may diverge. |
| Shared contracts and local data | `apps/api/src/routes/sync.ts:30-53,266,429-450`; `apps/varchasv/lib/sync/api_client.dart:50-52`; `apps/varchasv/lib/sync/sync_service.dart:240`. Review pull and push at field level, outbox revisions, change history, cursors, new client capability and read-only behavior for unsupported versions. | An older client can reject a new response or submit pending GST documents whose server-side totals differ. Release a coordinated client cutover, or keep a separate legacy endpoint/backend for old fleets until they upgrade. Never silently accept incompatible writes. |
| Translations, docs and tests | `packages/i18n/messages/`, Flutter ARBs and generated locale sources, README, setup and release notes, feature docs, user help, test matrix, synthetic data and tax vectors. Preserve an archived original revision for rollback evidence. | Strings survive in other languages, fixture regeneration drifts, or support guides send users to removed features. |

## Confirmed non-GST removals

| Area | Scope and surviving behavior |
|---|---|
| TDS and TCS | Review `apps/api/src/routes/tds.ts`, services `tds.ts`, `tcs.ts`, `tcssections.ts`, commission withholding and web accounts, master, report and certificate views. Remove thresholds, section maps, PAN-based tax rules, deposits/challans and tax exports such as 26Q, 27EQ and 194Q workpapers. Keep ordinary commissions, receipts, payables and posted vouchers. Review PAN for any independently retained data use. |
| Payroll income tax | Review `packages/domain/src/payroll.ts:187,246`, Fastify payroll/statutory services, payroll settings and Flutter payroll views. Remove regimes, slabs, declarations, withholding, prior-employer tax, Form 16 and salary TDS output. Retain ordinary payroll, benefits, loans and non-tax deductions. Check historical net pay and statutory behavior outside tax scope. |
| Asset tax depreciation | Remove the income-tax asset view and tax books, blocks and schedules across API, DB, UI and reports. Retain asset registers and accounting book depreciation. |
| Cross-cutting | Trace tax-only ledger keys, report measures, scheduled exports, permissions, seeds and docs. Preserve historical balances and audit evidence. |

## Fresh-install implementation and verification

- Removed historical catalogue conversion, apply/revert SQL and conversion assertions from the installer smoke script. Backups and restore coverage for Manav data still apply.
- The web signup form no longer asks for a GSTIN. Standalone first-run API setup ignores that field if a caller submits it. The hosted signup API retains its existing contract.
- The Standalone counter uses one shared tax-free calculator for API posting and browser checkout, including schemes, coupons, loyalty discounts and rounding. Browser and direct-print counter receipts suppress tax identifiers, rates and sections. The x86 Terminal uses the connected server's behavior.
- Legacy Flutter offline counter writes are rejected on the Standalone server until Flutter uses the same pricing. All historical sources and hosted tax routes remain available in the original revision.
- Sales and purchasing documents, catalogue masters, returns spanning other document types, non-GST tax, tax menus/reports, translations, and storage still need the rest of the cutover. The fresh-install bootstrap currently applies the existing schema. A standalone POS change is insufficient for a tax-free release.
- For final acceptance, exercise pricing, returns and ledgers with new synthetic businesses, compare 58/80 mm and A4 output, run the new installed smoke, and verify that the fresh schema contains no tax-only columns or permissions.
