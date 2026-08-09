# Architecture and security design

## Design intent

The application uses AWS-managed services at each layer and keeps synchronous request processing separate from email delivery. It is designed for the assigned `eu-north-1` sandbox, low idle cost, automatic scaling, and explicit authorization. No component requires a VPC, NAT gateway, always-on host, or custom identity store.

The [draw.io source](diagrams/system-architecture.drawio) is editable, and the [SVG preview](diagrams/system-architecture.svg) is suitable for Markdown and browser viewing.

## Components and responsibilities

| Layer | AWS service or component | Responsibility |
|---|---|---|
| Web | React + TypeScript on Amplify Hosting | Authentication screens, role-aware task workflows, safe client validation, token attachment, and clear errors. |
| Identity | Cognito User Pool | Signup, mandatory email verification, login, token issuance, `Admins` and `Members` groups, disabled-user enforcement. |
| Signup controls | Pre Sign-up Lambda | Reject every email domain except exact `amalitech.com` and `amalitechtraining.org`; never auto-confirm or auto-verify. |
| Group bootstrap | Post Confirmation Lambda | Add a newly confirmed organizational user to `Members`; initial Admin promotion remains an explicit operator action. |
| API edge | API Gateway REST API + Cognito User Pool authorizer | TLS entry point, bearer-token rejection, CORS, throttling, request IDs, and X-Ray tracing. |
| Business logic | Capability-focused Lambda handlers | Validate inputs, derive identity from authorizer claims, enforce group and assignment authorization, and make conditional data changes. |
| Data | DynamoDB Tasks and Assignments tables | Store task state and membership relationships using keys and indexes defined from access patterns. |
| Events | DynamoDB Streams | Emit committed Assignment inserts and Task modifications for asynchronous notification processing. |
| Notifications | Assignment and status notification Lambdas | Filter stream events, resolve current recipients, claim idempotency keys, send through SES, and return partial batch failures. |
| Failure retention | SQS failure queue | Retain stream records after bounded retries for diagnosis and controlled replay. |
| Operations | CloudWatch and X-Ray | Structured logs, metrics, traces, dashboard, alarms, correlation, and failure diagnosis. |

Each Lambda receives a separate IAM role scoped to only the tables, indexes, Cognito operations, SES actions, queues, logs, and tracing operations that handler needs.

## Trust boundaries

1. **Public browser boundary:** Browser input and local role state are untrusted. Hiding a button is not authorization.
2. **Identity boundary:** Cognito accepts signup only after the Pre Sign-up Lambda validates the exact normalized domain. Verification is mandatory before confirmation and usable login.
3. **API boundary:** API Gateway rejects absent or invalid Cognito tokens before a protected Lambda is invoked. Every business route is protected; only generated CORS preflight responses do not invoke business logic.
4. **Business authorization boundary:** A Lambda uses the authorizer's `sub` and `cognito:groups` claims. It never accepts a caller-supplied identity as proof of the caller.
5. **Data boundary:** Conditional writes enforce duplicate and version rules even when requests race. Member reads and writes require an Assignment record for the caller's `sub`.
6. **Event boundary:** Email is triggered only from committed DynamoDB stream records. Notification handlers treat stream delivery as at-least-once and use per-event, per-recipient idempotency records.

Tokens, credentials, raw email bodies, and authorization headers must never be logged. Task content is treated as internal data and is disclosed only after authorization.

## Signup and authenticated request flow

### Signup and verification

1. The user enters an email in the React application. Client-side validation provides immediate feedback but is not trusted.
2. Cognito invokes the Pre Sign-up Lambda. The Lambda trims and normalizes the email domain and accepts only an address whose domain is exactly `amalitech.com` or `amalitechtraining.org`. Personal domains, subdomains, extra suffixes, missing domains, and spoofed forms are rejected.
3. The trigger leaves `autoConfirmUser` and `autoVerifyEmail` false. Cognito sends its verification message and keeps the user unconfirmed.
4. After the user completes Cognito email verification, the Post Confirmation Lambda adds the confirmed user to `Members`.
5. Admin membership is never self-selected. The initial Admin is promoted through a documented operator bootstrap after identity checks.

The SPA uses a public Cognito app client without a client secret. The selected initial client flow uses Amplify Auth against the User Pool rather than a hosted OAuth redirect, so an Authorization Code/PKCE flow is not required. If a Hosted UI is introduced later, Authorization Code with PKCE is mandatory.

### Protected API request

1. The confirmed user signs in and the SPA obtains a Cognito ID token.
2. The SPA sends `Authorization: Bearer <id-token>` and an optional client correlation ID to API Gateway.
3. The Cognito User Pool authorizer validates the ID token because the REST API methods do not declare OAuth authorization scopes. Missing, malformed, expired, wrong-pool, wrong-client, or invalid tokens receive `401` without invoking business logic.
4. API Gateway invokes the route Lambda and supplies verified claims.
5. The Lambda requires `token_use` to equal `id`, verifies the expected app-client audience, validates `sub` and group claims, then checks the route permission. Member task access also requires an Assignment item whose `userSub` equals the verified `sub`.
6. The Lambda validates the request body and executes a keyed DynamoDB operation. Updates use the supplied `expectedVersion` in a condition expression.
7. The response follows the shared JSON schema and includes `X-Request-Id`. Authorization errors do not disclose whether an inaccessible task exists.

## Actor and route permissions

| Operation | Admin | Assigned Member | Other Member |
|---|---:|---:|---:|
| List eligible Members | Allow | Deny | Deny |
| Create task | Allow | Deny | Deny |
| List tasks | All tasks | Own assigned tasks | Own assigned tasks only |
| Read one task | Allow | Allow | Deny without existence disclosure |
| Edit title, description, or due date | Allow | Deny | Deny |
| List or add assignments | Allow | Deny | Deny |
| Update non-closing status | Allow | Allow | Deny |
| Close task | Allow | Deny | Deny |

The API returns `401` when authentication is absent or invalid, `403` when a verified caller lacks an operation permission, `404` when an authorized lookup has no resource, `409` for duplicate or stale conditional writes, and `422` for a valid JSON document that violates field or state rules.

## Task status state machine

Task status values are `PENDING`, `IN_PROGRESS`, `COMPLETED`, and `CLOSED`.

| Current status | Requested status | Admin | Assigned Member | Reason |
|---|---|---:|---:|---|
| `PENDING` | `IN_PROGRESS` | Allow | Allow | Work starts. |
| `IN_PROGRESS` | `PENDING` | Allow | Allow | Work returns to the queue. |
| `IN_PROGRESS` | `COMPLETED` | Allow | Allow | Work is reported complete. |
| `COMPLETED` | `IN_PROGRESS` | Allow | Allow | Work needs correction. |
| Any non-closed status | `CLOSED` | Allow through close route | Deny | Closing is an Admin operation. |
| `CLOSED` | Any other status | Deny | Deny | Closed is terminal for this project. |
| Any status | Same status | No-op response; no write | No-op response; no write | Prevents a false stream notification. |

Every real status write includes `expectedVersion`. DynamoDB increments `version` atomically only when the stored version matches; a stale writer receives `409`. Metadata updates use the same concurrency rule. Closing has its own Admin-only route so a Member cannot smuggle `CLOSED` into a general update.

## Assignment notification flow

1. An Admin requests an assignment using an eligible Member's Cognito `sub`.
2. The Lambda re-resolves the user from the `Members` group and verifies that the account exists, is enabled, is confirmed, has a verified email, and still uses an approved exact domain.
3. The Lambda conditionally creates the Assignment item. An existing `(taskId, userSub)` pair returns `409`, so no duplicate stream insert or email is produced.
4. The Assignments stream emits an `INSERT` record after the write commits.
5. The assignment notification Lambda ignores non-insert records, re-resolves the current recipient, and rejects an ineligible recipient without disclosing task data.
6. The handler conditionally claims an idempotency key composed from notification type, stream event ID, and recipient `sub`, sends through SES, and records the result.
7. Successful records are omitted from `batchItemFailures`. Failed records are returned individually for retry; exhausted failures are retained in SQS and raise an alarm.

## Status-change notification flow

1. An Admin or assigned Member requests an allowed transition with the expected task version.
2. A conditional Task update commits the new status and version.
3. The Tasks stream emits old and new images. The status notification Lambda proceeds only when `OldImage.status` differs from `NewImage.status`.
4. The handler queries all assignments for the task and resolves the current Admin group and each assigned Member in Cognito.
5. It keeps only enabled, confirmed, verified users from an approved exact domain, deduplicates recipients, and includes the Member who made the change when still eligible.
6. Each recipient is processed with a distinct idempotency key before SES delivery.
7. Partial failures retry only failed stream records. Terminal failures reach SQS and become visible through CloudWatch alarms.

Email processing is eventually consistent and at-least-once. DynamoDB and SES cannot form one atomic transaction, so absolute exactly-once email is not claimed. A short processing lease plus a completed idempotency record minimizes both duplicate sends and permanently abandoned work; expired incomplete claims can be retried.

## Data consistency and privacy decisions

- Assignment creation uses `attribute_not_exists` on the composite key.
- Task mutation uses a conditional `version = expectedVersion` update and atomically increments the version.
- Member list queries use the member-task GSI and `BatchGetItem`; they never scan Tasks or Assignments.
- A Member's unauthorized single-task lookup returns the same non-disclosing denial whether the task is absent or assigned to someone else.
- Notifications fetch current recipient eligibility instead of trusting a stale email copied into an Assignment item.
- Structured logs contain identifiers, event type, latency, status, and request ID, but not token values, email bodies, credentials, or full sensitive payloads.
- Frontend origin allowlists are environment-specific. A wildcard origin is not used for protected routes.

## Scaling and cost behavior

API Gateway, Lambda, Cognito, DynamoDB on-demand capacity, SES, SQS, Amplify, CloudWatch, and X-Ray scale without an always-on application server. Stateless Lambda handlers keep durable state in DynamoDB and can reuse initialized SDK clients during warm invocations. Concurrency, stream iterator age, DynamoDB throttles, cold starts, and notification catch-up will be measured before tuning memory, timeouts, or concurrency.

The first deployment uses no provisioned concurrency, no reserved capacity, and no remote-state resources unless sandbox validation justifies them. Finite log and queue retention limits ongoing cost.

