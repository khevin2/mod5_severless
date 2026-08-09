# Phase 1 acceptance design review

## Review result

The Phase 1 design addresses every final acceptance item without claiming that later implementation or deployed tests have passed. Security is enforced at both API Gateway and Lambda, identity is derived from verified claims, data paths are key-based, notifications begin from committed stream events, and operational failure paths are part of the architecture rather than an afterthought.

The technical design has no Phase 1 blocker. The following external facts still affect later execution:

- The supplied submission date has passed and requires instructor clarification.
- The SES account is in the sandbox and the latest preflight found no verified identities in `eu-north-1`; required sender and live recipient identities must be verified before notification acceptance testing.
- Only one Member test address is currently available. Live tests can prove the Admin-plus-Member path; automated notification tests must use distinct synthetic recipients to prove multi-member fan-out.
- Terraform/provider versions, concrete Lambda runtime, sandbox mutation permissions, Amplify URL, and measured alarm/load thresholds are intentionally finalized in their implementation phases.

## Acceptance coverage

`Designed` below means the contract and enforcement point are defined. It does not mean the runtime acceptance test has executed.

| ID | Acceptance case | Phase 1 design coverage | Proof phase | Design state |
|---|---|---|---|---|
| A01 | Approved `@amalitech.com` signup | Exact normalized domain allowlist in the Pre Sign-up Lambda; no auto-confirm or auto-verify. | Phase 3 signup and verification test | Designed |
| A02 | Approved `@amalitechtraining.org` signup | Same server-side exact-domain rule and mandatory Cognito verification. | Phase 3 signup and verification test | Designed |
| A03 | Personal, malformed, subdomain, or spoofed email | Server-side parser accepts only one valid address with one of the two exact domains; client check is advisory. | Phase 3 parameterized rejection tests | Designed |
| A04 | Unverified user | Cognito confirmation is required; Post Confirmation group assignment happens only after verification. | Phase 3 login and protected-route test | Designed |
| A05 | Missing, invalid, or expired token | Every business route uses the Cognito authorizer; no public health/business handler is defined. | Phase 3 deployed API tests | Designed |
| A06 | Member attempts task creation or assignment | Lambda route matrix requires `Admins`; frontend hiding is not trusted. | Phases 3-4 direct API tests | Designed |
| A07 | Admin creates, edits, assigns, and closes task | Dedicated task, assignment, and Admin-only close operations are in the OpenAPI contract. | Phase 4 API workflow | Designed |
| A08 | Member lists tasks | Query caller's `sub` through MemberTasks GSI, then batch-get Tasks; no caller identity parameter. | Phase 4 API workflow | Designed |
| A09 | Member accesses unassigned task | Exact Assignment lookup gates data retrieval and returns a non-disclosing denial. | Phase 4 authorization test | Designed |
| A10 | Assigned Member updates allowed status | Claims-derived `sub`, Assignment check, transition table, and version condition guard the status route. | Phase 4 state tests | Designed |
| A11 | Member attempts to close task | `CLOSED` is excluded from Member status input and exposed through an Admin-only close route. | Phase 4 direct API test | Designed |
| A12 | Duplicate assignment | Composite assignment key plus conditional `PutItem`; duplicate maps to `409` and creates no stream insert. | Phases 4-5 concurrency and email test | Designed |
| A13 | Assignment to deleted, disabled, unverified, or non-Member | Assignment handler re-resolves Members group, enabled state, confirmation, verified email, and exact domain. | Phase 4 directory-state tests | Designed |
| A14 | Concurrent stale task update | Mutable task commands require `expectedVersion`; conditional update increments version and maps failure to `409`. | Phase 4 concurrent update test | Designed |
| A15 | New assignment email | Assignments stream `INSERT` invokes a dedicated idempotent notification handler after commit. | Phase 5 SES and stream test | Designed; SES setup pending |
| A16 | Task status-change email | Tasks stream compares old/new status; recipients are Admins plus every current eligible assignee, including the actor. | Phase 5 SES and fan-out tests | Designed; SES setup pending |
| A17 | Retried or partially failed stream batch | Per-recipient idempotency design plus Lambda partial batch responses and batch bisection. | Phase 5 duplicate and partial-failure tests | Designed |
| A18 | Terminal notification failure | Bounded retries, SQS on-failure destination, finite retention, and queue-depth alarm. | Phases 5 and 7 failure injection | Designed |
| A19 | Frontend opened without login | React route guard restores session or redirects to authentication; backend remains independently protected. | Phase 6 Amplify browser test | Designed |
| A20 | Frontend authorization controls | Group-aware Admin and Member experiences mirror the backend permission matrix. | Phase 6 two-role browser test | Designed |
| A21 | Terraform quality gate | `infra/` boundary, ignored state/plans, version pinning requirement, format/init/validate/plan/lint/scan gates, and plan review are specified. | Phase 2 commands and evidence | Designed |
| A22 | Application quality gate | Backend and frontend lint, type, unit, integration, build, and contract gates are included in the test strategy. | Phases 3-6 build/test output | Designed |
| A23 | Observability | Correlation-aware JSON logs, redaction, X-Ray, metrics, dashboard, finite retention, and sync/async alarms are specified. | Phase 7 request and failure traces | Designed |
| A24 | Scalability and cold starts | Stateless handlers, client reuse, on-demand data, no initial provisioned concurrency, and a measurement-first test plan are specified. | Phase 8 measurements | Designed |
| A25 | Secret and privacy gate | Public SPA configuration is non-secret; credentials/state/plans/env files are ignored; logs and evidence have explicit redaction rules. | Every phase plus final scan | Designed |
| A26 | Documentation gate | Root guide links goals, architecture, security, data, API, deployment, testing, monitoring, teardown, and acceptance coverage. | Phase 9 reproducibility review | Designed |
| A27 | Controlled teardown | Reviewed destroy plan, explicit authorization, account/Region/state/tag checks, evidence preservation, and empty-state verification are specified. | Phase 10 authorized teardown | Designed |

## Design decisions checked against the assignment

| Assignment expectation | Design response |
|---|---|
| React hosted on Amplify | React + TypeScript SPA with manual Amplify artifact deployment for the initial sandbox release. |
| Cognito authentication and approved organizational emails | User Pool, exact-domain Pre Sign-up validation, mandatory verification, and public client without secret. |
| Admin and Member RBAC | Cognito groups plus route-level Lambda checks and assignment-level ownership checks. |
| API Gateway and Lambda backend | REST API with Cognito User Pool authorizer, capability-focused stateless handlers, and per-handler IAM. |
| DynamoDB task and assignment storage | Query-first Tasks and Assignments tables with a member-task GSI, conditional writes, encryption, PITR, and streams. |
| Assignment and status emails | Separate DynamoDB stream consumers, current-recipient validation, SES, idempotency, partial failure handling, and SQS retention. |
| Invalid tokens and unauthenticated frontend | Gateway rejection plus protected React routes and session restoration. |
| Duplicate and deactivated-user controls | Composite-key conditions and live Cognito eligibility checks before assignment. |
| Terraform where it is effective | Terraform owns durable AWS infrastructure, IAM, integrations, configuration, dashboards, and alarms; one-time Admin bootstrap and manual Amplify artifact upload remain explicit operator steps. |
| Assigned sandbox and cost awareness | `eu-north-1`, on-demand DynamoDB, finite retention, no VPC/NAT/servers, and no unmeasured provisioned concurrency. |

## Phase 1 exit review

- The full component topology, trust boundaries, two event flows, authorization matrix, and state machine are documented.
- The OpenAPI contract defines protected routes, request and response schemas, common errors, optimistic concurrency, and cursor pagination.
- DynamoDB operations and indexes are mapped to every required read/write path without a planned scan.
- Environments, names, tags, retention, CORS, state, hosting, logging, scaling, and evidence conventions are recorded.
- Later acceptance items have explicit enforcement and proof locations; none are misreported as executed.
- The design includes only required managed serverless services and supporting operational controls.

