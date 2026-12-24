# Known Failing Tests (baseline)

- src/tests/pipeline-authorization.test.ts — Phase 1 changeDealStageAction no-session: generic error instead of session
- src/tests/pipeline-authorization.test.ts — Phase 1 changeDealStageAction allowed case: service failure
- src/tests/pipeline-authorization.test.ts — Phase 5 intro mail no-session: 500 not 401
- src/tests/pipeline-authorization.test.ts — Phase 5 sample request no-session: 500 not 401
- src/tests/pipeline-authorization.test.ts — Phase 5 dispatch samples no-session: 500 not 401
- src/tests/pipeline-authorization.test.ts — Phase 6 quote approve self-approval message casing
- src/tests/pipeline-authorization.test.ts — Phase 6 quote approve allowed: service failure
- src/tests/pipeline-authorization.test.ts — Phase 6 quote approve SUPER_ADMIN: service failure
- src/tests/pipeline-authorization.test.ts — Phase 7 sales doc create no-session: generic error
- src/tests/pipeline-authorization.test.ts — Phase 7 sales doc deal LOST: generic error
- src/tests/pipeline-authorization.test.ts — Phase 7 sales doc deal REJECTED: generic error
- src/tests/pipeline-authorization.test.ts — Phase 7 sales doc deal WON allowed: service failure
- src/tests/pipeline-authorization.test.ts — Role reopen closed deals: false instead of true
- src/tests/pipeline-authorization.test.ts — Role dispatch samples: false instead of true
- src/services/daily-report.service.test.ts — getTodayReportDraft returns computed draft: filesUploadedCount mismatch
