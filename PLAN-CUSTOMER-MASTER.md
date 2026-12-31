# Customer Master — PLAN ONLY

Status: proposed. No code, no migrations, no database access in this step. Start from latest `origin/master`.

## Scope
Customer Master = company (name, contact person, address, city, state, country, GST no.) + several contacts per company, one marked primary. Single source of truth: existing `Company` and `Contact` models. **No parallel `customers` table, no duplicate pages.** `/customers` already exists as the unified view over companies + contacts and stays the entry point.

## 1. Inventory — every place that creates / types / edits a company or contact

### Company
| # | File | What it does |
|---|------|--------------|
| 1 | `src/app/companies/actions.ts` | `createCompanyAction`, `updateCompanyAction`, `deleteCompanyAction`. Schema `companySchema`. Duplicate block by `normalizedName` / `gstinNormalized`; GSTIN format check via `isValidGstin`. Activity + audit logging. |
| 2 | `src/app/companies/new/company-form.tsx` + `page.tsx` | Create Company form (Server Action). |
| 3 | `src/app/companies/[id]/company-detail-form.tsx` + `page.tsx` | Edit Company form (updateCompanyAction). |
| 4 | `src/app/companies/page.tsx` | `/companies` list screen (`CompaniesTable`). Links to `/customers` ("Customer Master"). |
| 5 | `src/app/services/company.service.ts` | `findOrCreateCompanyByName` (+ alias `findOrCreateCompany`), `getCompaniesPage`, `getCompanyOptions`, `getCompanyById`. Case-insensitive name match. |
| 6 | `src/app/api/mobile/companies/route.ts` | `GET` — companies list for mobile dropdowns (id, name, phones, emails). Read-only. |
| 7 | `src/app/deals/actions.ts` | `createDealAction`/`updateDealAction` call `findOrCreateCompanyByName` (~lines 249, 417). Deal also stores denormalized `contactPerson`/`email`/`phone`. |
| 8 | `src/app/field-sales/actions.ts` | Calls `findOrCreateCompanyByName` (~109, ~249). |
| 9 | `src/app/api/mobile/contacts/route.ts` POST | Calls `findOrCreateCompanyByName` when `company` name given instead of `companyId` (~96). |
| 10 | `src/app/api/mobile/visits/route.ts` + `visits/[id]/route.ts` | Call `findOrCreateCompanyByName` (~96/~135 and ~113/~152 respectively). |
| 11 | `src/app/contacts/actions.ts` | `createContactAction`/`updateContactAction`/`scanAndCreateContactAction` call `findOrCreateCompanyByName` (~85, ~424). |
| 12 | `src/lib/customer-identity.ts` | `buildCompanyIdentity`, `normalizeName`, `normalizeGstin`, `isValidGstin`, `getGstinState`, `duplicateCompany*Message`. |
| 13 | `src/lib/gstin-state.ts` | `GSTIN_STATE_MAP` (first 2 GSTIN digits -> state), `getStateNameFromGstin`. |

### Contact
| # | File | What it does |
|---|------|--------------|
| 1 | `src/app/contacts/actions.ts` | `createContactAction`, `updateContactAction`, `scanAndCreateContactAction`, `bulkDeleteContactsAction`. Schema `contactSchema` incl. `isPrimary`. Duplicate block by `emailKey` + normalized name per company. One-primary-per-company enforced in transaction. |
| 2 | `src/app/contacts/new/contact-form.tsx` + `page.tsx` | Create Contact form (`CompanySelect`, `isPrimary` checkbox). |
| 3 | `src/app/contacts/[id]/contact-detail-form.tsx` + `page.tsx` | Edit Contact form. |
| 4 | `src/app/contacts/business-card-scanner.tsx` | Card scan UI -> `scanAndCreateContactAction`. |
| 5 | `src/app/api/contacts/scan/route.ts` | Card scan OCR API (AI extraction). Returns contact payload; does not persist. |
| 6 | `src/app/api/mobile/contacts/route.ts` | `GET` contacts list (owner-scoped); `POST` create contact (mirrors `scanAndCreateContactAction`). |
| 7 | `src/app/services/contact.service.ts` | `findOrCreateContactByName`, `getContactsPage`, `getContactOptions`, `getContactById`. Phone-number-as-name safeguard. |
| 8 | `src/app/deals/actions.ts` | Calls `findOrCreateContactByName` (~274, ~443). |
| 9 | `src/app/field-sales/actions.ts` | Calls `findOrCreateContactByName` (~117, ~261). |
| 10 | `src/app/api/mobile/visits/route.ts` + `visits/[id]/route.ts` | Call `findOrCreateContactByName`. |
| 11 | `src/lib/contact-dedupe.ts` | `buildContactEmailKey`, `duplicateContactEmailMessage`. |
| 12 | `src/lib/customer-identity.ts` | `buildContactIdentity`, `duplicateContactNameMessage`. |

### findOrCreate summary (all call sites)
- `findOrCreateCompanyByName` (`src/services/company.service.ts:165`): defined once; called from `contacts/actions.ts`, `deals/actions.ts`, `field-sales/actions.ts`, `api/mobile/contacts/route.ts`, `api/mobile/visits/route.ts`, `api/mobile/visits/[id]/route.ts`.
- `findOrCreateContactByName` (`src/services/contact.service.ts:193`): defined once; called from `deals/actions.ts`, `field-sales/actions.ts`, `api/mobile/visits/route.ts`, `api/mobile/visits/[id]/route.ts`.

### Screens that show /companies and /contacts
- `src/app/companies/page.tsx` — `/companies` (CompaniesTable; "Customer Master" link to `/customers`)
- `src/app/companies/[id]/page.tsx` — `/companies/[id]` detail (contacts list, deals, activity)
- `src/app/contacts/page.tsx` — `/contacts` (ContactsTable; BusinessCardScanner; "Customer Master" link)
- `src/app/contacts/[id]/page.tsx` — `/contacts/[id]` detail
- `src/app/customers/page.tsx` — `/customers` unified Customer Master (companies or contacts tab) — **already exists, do not duplicate**
- Components: `src/components/crm/companies-table.tsx`, `src/components/crm/contacts-table.tsx`

### Downstream customer picking
- Deals: `companyId` / `contactId` already exist on `Deal`; deal-form uses `CompanySelect` by ID. Denormalized `contactPerson`/`email`/`phone` also stored.
- Samples: `customerName` **string** only (`sample-request.service.ts`, `src/app/samples/actions.ts`, `components/samples/sample-request-form.tsx`).
- Quotes: `customerName` **string** only (`quote.service.ts`, `src/app/quotes/actions.ts`, `components/quotes/quotation-form.tsx`).
- Sales: `SalesTransaction.customerId -> Company` already exists (`src/app/sales-tracking/actions.ts`). `SalesDocument.customerName` is a denormalized string.
- Voice agent (`src/app/api/voice/ask/route.ts` + `src/services/voice-agent.ts`): read-only tools (activity summary, leads, deals, visits). No company/contact create or type. No change needed unless voice lookup is requested.

## 2. The plan

### Principle
Improve existing company screens; reuse `Company` + `Contact`; no new `customers` table; no new `/customers-*` duplicate pages.

### A. Name normalization alias map (Pvt Ltd == Private Limited)
Extend `normalizeName` in `src/lib/customer-identity.ts` with an alias pass before uppercasing/collapsing spaces: `PVT LTD` == `PRIVATE LIMITED`, `LTD` == `LIMITED`, `CORP` == `CORPORATION`, `CO` == `COMPANY`, `&` == `AND`, remove punctuation. Applied to company name dedupe key and contact name dedupe key.

### B. GSTIN: format check + state must match GSTIN state code
Keep `isValidGstin` (15-char pattern + check digit). Add cross-field check: `company.state` must equal `getGstinState(gstin)` (first 2 digits via `GSTIN_STATE_MAP`) whenever GSTIN is present. Wire into `createCompanyAction` and `updateCompanyAction` (and any future mobile company create) as a field error on `state`/`gstin`. Not applied retroactively to existing rows (data-audit report instead, optional).

### C. Improve existing company screens (no parallel pages)
- `/companies/[id]` detail: show full contacts list for the company with primary badge, GSTIN badge, address card, linked deals/quotes/samples.
- `/companies` table: optional GSTIN column, state filter not required.
- `/contacts` table: show company name + primary badge (already partly present).
- Keep `/customers` as the single Customer Master entry point (companies/contacts tabs already there).

### D. Several contacts per company, one primary
Already modeled (`Contact.companyId`, `Contact.isPrimary`, unique-one-primary-per-company enforced in `createContactAction`/`updateContactAction`). Ensure contact list views surface the company and primary indicator; no schema change.

### E. Duplicate blocking: GSTIN first, then normalized name
Company create/update: if GSTIN given, block by `gstinNormalized`; else block by `normalizedName` (with alias map from A). Existing behavior already does this; the plan is to keep it and extend normalization with aliases (A) and the state check (B). Contact dedupe stays emailKey + normalized-name-per-company.

### F. Excel/CSV company import with preview, text exactly as typed
New flow mirroring the products import (`src/app/products/actions.ts`: preview -> confirm):
1. `importCompaniesPreviewAction(file)` -> parses `.csv`/`.xlsx` via `sheet-import` (`cellText` returns the displayed value, so text is kept exactly as typed), maps columns (company name, contact person, address, city, state, country, GST no., phone, email, industry), runs dedupe (GSTIN then normalized name) + GSTIN/state validation per row, returns preview rows with status (`new` / `duplicate` / `invalid`) and reasons.
2. `importCompaniesConfirmAction(selected rows)` -> creates companies via shared company identity logic (reuses `buildCompanyIdentity` + duplicate checks), creates the "contact person" as a primary contact when a name is provided.
No schema change. Reuse `sheet-import`, `exceljs`, `AddressFields` concepts where helpful.

### G. Deals, samples, quotes, sales pick a customer by ID
- **Deals**: already `companyId`/`contactId` on `Deal`; deal form picks company by ID. Mostly done — document, optionally surface primary contact default.
- **Sales**: `SalesTransaction.customerId -> Company` already exists. Done.
- **Samples**: `SampleRequest.customerName` is a string. Add optional `companyId` (+ `contactId`) to `SampleRequest`; keep `customerName` denormalized (derive from company at write time so PDFs/emails keep working).
- **Quotes**: `Quotation.customerName` is a string. Add optional `companyId` (+ `contactId`) to `Quotation`; keep `customerName` denormalized.
- Sales documents (`SalesDocument.customerName`): out of strict scope but same pattern applies if later requested.

## 3. Per-change: schema & migration, existing records, breakage (esp. mobile API), tests

### Change 1 — Name alias map (`normalizeName`)
- Schema: none (`normalizedName` exists).
- Migration: none required for new writes. Optional one-off backfill script to re-compute `normalizedName` on existing companies/contacts so legacy rows dedupe under the new aliases (not a migration; run manually).
- Existing records: unchanged unless backfill run.
- Breakage: none for reads; more name-based duplicates detected on create/update (intended).
- Tests: unit tests for alias pairs (`Pvt. Ltd.` vs `PRIVATE LIMITED`, `Ltd` vs `Limited`, `&` vs `and`, punctuation stripping).

### Change 2 — GSTIN state-code match
- Schema: none (`state`, `gstin` exist).
- Migration: none.
- Existing records: rows saved before this rule may violate it; do not block existing rows. Optional data audit to list mismatches.
- Breakage: company create/update forms reject previously-allowed combos (e.g. GSTIN `27…` = Maharashtra with state `Karnataka`). Mobile API: `GET /api/mobile/companies` read-only, unaffected. `POST /api/mobile/contacts` does not set company state, unaffected. If a mobile company-create endpoint is added later it must reuse this validation.
- Tests: unit test `getGstinState` map; integration test company action rejects mismatched state/GSTIN and accepts matching.

### Change 3 — Company screen improvements
- Schema/migration: none.
- Existing records: none.
- Breakage: none (additive UI).
- Tests: component/visual tests optional; e2e for detail page contacts panel.

### Change 4 — Contacts per company / primary
- Schema/migration: none (`isPrimary`, `companyId` exist; transactional single-primary already in actions).
- Existing records: companies with multiple `isPrimary=true` contacts (legacy) — optional cleanup script; write path now guarantees one primary.
- Breakage: none.
- Tests: unit test single-primary invariant in create/update contact actions.

### Change 5 — Excel/CSV company import with preview
- Schema/migration: none.
- Existing records: import creates new companies; duplicates skipped per GSTIN then normalized name; optionally fills blanks on existing company (opt-in, mirroring `findOrCreateCompanyByName.canUpdateCompany`).
- Breakage: none (new endpoint).
- Tests: preview action unit tests (header aliasing, row parsing, `cellText` exactness, dedupe flags, GSTIN/state invalid rows); confirm action integration test (creates companies + primary contact, skips duplicates).

### Change 6 — Samples/quotes pick customer by ID
- Schema: add optional `companyId` (and `contactId`) to `SampleRequest` and `Quotation` models; indexes on `organizationId, companyId`.
- Migration: yes — `ALTER TABLE sample_requests ADD COLUMN companyId...` / `quotations...` (Prisma migration, not applied in this step). Existing rows: `NULL`. Optional backfill matching `customerName` to company name (fuzzy, manual).
- Existing records: keep rendering `customerName` denormalized so quotes/samples PDFs, emails, tables, approvals keep working unchanged. New writes set `customerName` from the selected company.
- Breakage: mobile API and voice agent do not touch samples/quotes — unaffected. Quote/sample forms change from free-text customer name to company picker (with free-text fallback); update `quotation-form.tsx` and `sample-request-form.tsx` accordingly.
- Tests: service unit tests (create with companyId derives customerName), route tests, confirmation that old `customerName`-only rows still render.

## 4. PR split (in order, dependent)

| PR | Content | Schema/Migration |
|----|---------|------------------|
| 1 | Name alias map in `normalizeName` + unit tests | none |
| 2 | GSTIN state-code cross-field validation in company create/update actions + tests | none |
| 3 | Company detail/list screen improvements (contacts panel, GSTIN badge, primary badges on contact screens) | none |
| 4 | Excel/CSV company import with preview + confirm + tests | none |
| 5 | `companyId`/`contactId` on `SampleRequest` and `Quotation`; migration; backfill script (manual); update samples/quotes actions + forms to pick customer by ID; keep `customerName` denormalized | yes |
| 6 | Mobile API audit: ensure company/contact create paths reuse shared validation; document voice agent as read-only (no change unless voice lookup requested); mobile contacts dedupe 409 tests | none |

## 5. Questions for you

1. **Samples/quotes backfill:** for existing rows, should `companyId` be backfilled by fuzzy-matching `customerName` to a company (manual script), or left `NULL` with `customerName` kept as-is?
2. **Company import duplicates:** strictly create-or-skip, or also fill blank address/GSTIN fields on an existing company (opt-in, like `canUpdateCompany`)?
3. **GSTIN/state mismatch:** hard error blocking create/update, or warning + allow save?
4. **Mobile company creation:** there is no mobile endpoint to *create* a company today (only list). Should one be added, reusing the web company validation (GSTIN + state match)?
5. **Voice agent:** read-only today. Add voice company/contact lookup (read-only), or out of scope?
6. **Deals:** deals already use `companyId`/`contactId` — confirm no deal-form change needed beyond defaulting to the company's primary contact?
7. **Alias map:** any additional aliases required beyond `Pvt Ltd`/`Private Limited`, `Ltd`/`Limited`, `Corp`/`Corporation`, `Co`/`Company`, `&`/`and` (e.g. `LLP`, `PLC`)?

Stopping here for your approval before any code or migration is written.
