# Evidence index

This directory contains only reviewed, redacted submission evidence. Do not add AWS account identifiers, Cognito or API tokens, credentials, passwords, verification codes, email bodies, or unredacted personal addresses.

## Current command evidence

| Evidence | Location | What it establishes | Status |
|---|---|---|---|
| Terraform outputs | `terraform-outputs.json` | Non-secret deployed infrastructure outputs | Present; AWS account ID redacted and JSON validated on 2026-08-06 |
| Phase 8 workload | `phase8-performance.json` and `phase8-run-metadata.json` | Cold-environment candidate, warm requests, and bounded concurrency result | Present; all 31 requests returned HTTP 200 |
| Deployed integration | `phase8-integration.txt` | Authentication, CORS, Admin/Member, assignment, conflict, transition, and closure checks | Present; all checks passed on 2026-08-06 |
| Lambda reports | `phase8-lambda-reports.txt` | Initialization, duration, billed duration, memory, and X-Ray fields | Present; 31 REPORT entries and 3 initialization entries |
| CloudWatch metrics | `phase8-cloudwatch-metrics.json` | API, Lambda, DynamoDB, and stream metrics for the measured window | Present; includes latency, capacity, throttles, concurrency, errors, and iterator age |
| Notification sequence proof | `phase8-notification-sequence-proof.json` | Deployed partial-batch failures return the DynamoDB sequence number | Passed with a synthetic SES sandbox failure on 2026-08-06 |
| Backend unit tests | Run `cd backend && npm test` | Local authentication, CORS, notification, validation, and task-service behavior | Passed 13 tests under Node.js v24.18.0 on 2026-08-06 |
| Frontend checks | Run `cd frontend && npm run lint && npm run typecheck && npm test -- --run && npm run build` | Frontend quality and production build | Passed lint, type check, 1 Vitest test, and production build on 2026-08-06 |
| Terraform checks | Run `cd infra && terraform fmt -check -recursive && terraform validate` | Terraform formatting and configuration validity | Passed; final full plan reported `No changes` on 2026-08-06 |
| Dependency audits | Run `npm audit --omit=dev --audit-level=high` in `backend/` and `frontend/` | Production dependency advisory check | Both reported 0 vulnerabilities on 2026-08-06 |
| Terraform security scan | Run `tfsec infra` | Dedicated infrastructure security analysis | Executed; 17 findings remain (2 critical, 5 high, 2 medium, 8 low), so the security gate is not complete |

## Screenshot checklist

No screenshots are currently indexed. Before submission, add redacted screenshots that visibly show the successful result and enough service or browser context to identify it. At minimum, capture the deployed frontend workflow, Cognito verification and group result, protected API authorization denial, successful Admin and Member flows, notification outcome, and CloudWatch, X-Ray, alarm, or recovery evidence. Name each file for the behavior it proves and record the date and source command or workflow beside it in this index.
