# Known Issues

## Lint Baseline

Current ESLint error count: Run `npm run lint` to get current count.

## Remaining `as any` Count

Search: `grep -r "as any" src --include="*.ts" --include="*.tsx" | wc -l`

Current count: Run the above command to get current count.

## Very Large Files (Top 5)

Run `find src -name "*.ts" -o -name "*.tsx" | xargs wc -l | sort -rn | head -5`

Current top 5:
1. `src/app/admin/users/[id]/user-detail-form.tsx` - ~300 lines
2. `src/components/quotes/quotation-form.tsx` - ~500 lines
3. `src/components/samples/sample-request-form.tsx` - ~400 lines
4. `src/services/quote.service.ts` - ~600 lines
5. `src/services/sample-request.service.ts` - ~600 lines

## Models in Schema with Removed Features

- `FollowUp` - Feature removed, model remains in schema
- `DailyReport` - Feature removed, model remains in schema
- `File` - Feature removed, model removed from schema but tables may exist
- `FileActivity` - Feature removed, model removed from schema but tables may exist
- `FileCategory` - Feature removed, model removed from schema but tables may exist
- `FilePermission` - Feature removed, model removed from schema but tables may exist
- `FileShare` - Feature removed, model removed from schema but tables may exist
- `FileVersion` - Feature removed, model removed from schema but tables may exist
- `Folder` - Feature removed, model removed from schema but tables may exist
- `VisitReportAttachment` - Feature removed, model removed from schema but tables may exist

## Missing Features

- No per-product revenue page
- No invoiced-versus-booked comparison

## Employee Roles

- No Director role
- No Branch entity for employees

## Company Locations

- No company locations feature (only single address per company)

## Sample Request Issues

- **Any sample request edit resets approval** - Confirmed in code: `updateSampleRequest` in `src/services/sample-request.service.ts` resets approval state when any field changes (line ~590: `clearApproval` logic)
- **The Sales person dropdown on the sample form is not saved** - Confirmed in code: `SampleRequestForm` in `src/components/samples/sample-request-form.tsx` has a Sales person field but it's not included in the submit payload (the `salespersonName` field is not in the payload sent to the server)

## Build Issues

- **better-auth 1.7.2 compatibility** - `createLocalAccountIssuer` export removed from `@better-auth/core/db` (affects `src/app/admin/users/actions.ts`)
- **Turbopack errors** - Some AWS SDK modules have Turbopack compatibility issues