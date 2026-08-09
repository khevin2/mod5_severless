# Project conventions and operational choices

## Environments

| Name | Purpose | AWS resources |
|---|---|---|
| `dev` | The single assigned AWS Sandbox deployment used for integration, browser, load, and evidence work. | Yes, only after reviewed Terraform apply authorization. |
| `test` | Automated unit and contract tests using local fixtures or mocks by default. | No persistent AWS resources. |

This individual lab does not imply a production account. A future production environment would require separate accounts, identities, domains, budgets, retention, and change controls rather than reusing the sandbox configuration.

The Terraform variable `environment` accepts only declared values. The initial AWS value is `dev`, and the approved Region is `eu-north-1`.

## Naming

Use the project slug `serverless-task-manager` in documentation and `stm` where an AWS service limit makes the full slug impractical.

Default resource-name shape:

```text
serverless-task-manager-<environment>-<capability>
```

Examples:

```text
serverless-task-manager-dev-tasks
serverless-task-manager-dev-assignments
serverless-task-manager-dev-api
serverless-task-manager-dev-status-notifier
serverless-task-manager-dev-notification-failures
```

Terraform labels use lower snake case, Lambda source directories use lower kebab case, TypeScript variables use lower camel case, exported types use PascalCase, environment variables use upper snake case, API JSON fields use lower camel case, and CloudWatch metric names use PascalCase.

Names must be deterministic from project, environment, and capability. Do not embed a personal email, account number, access key, or randomly changing suffix unless the AWS service requires uniqueness; when uniqueness is required, derive a short stable suffix from non-secret deployment context.

## Common tags

Terraform applies these tags through the AWS provider wherever the service supports tagging:

| Tag | Value |
|---|---|
| `Project` | `serverless-task-manager` |
| `Environment` | `dev` |
| `ManagedBy` | `Terraform` |
| `Course` | `AmaliTech-Serverless` |
| `Owner` | `AmaliTech-Learner` |
| `DataClassification` | `Internal` |

Provider default tags are supplemented by a `Component` tag such as `api`, `identity`, `data`, `notifications`, `frontend`, or `observability`. Any resource that does not support tags is listed during plan review rather than falsely reported as tagged.

## Configuration and secrets

- The frontend receives only non-secret runtime configuration: Region, User Pool ID, public app client ID, and API base URL.
- The Cognito SPA client has no secret.
- Lambda configuration contains resource names, queue URLs, and operational limits, not long-lived AWS credentials.
- Lambda uses its execution role and the AWS SDK credential provider chain.
- Local `.env` files, Terraform variable values, state, and plans are ignored. A reviewed `.env.example` or `*.tfvars.example` may be tracked when it contains placeholders only.
- Sensitive values are neither Terraform outputs nor evidence. Outputs needed by scripts and the frontend are explicitly marked and reviewed.
- SES email templates avoid credentials, tokens, and unnecessary personal or task-sensitive content.

## API and browser conventions

- API base path: `/v1`.
- Media type: `application/json`; UTF-8 is assumed.
- Authentication: Cognito ID token in `Authorization: Bearer <token>`; REST API methods intentionally define no OAuth scopes, and Lambda requires `token_use=id` plus the expected app-client audience.
- Dates: ISO 8601 calendar date (`YYYY-MM-DD`); timestamps: UTC RFC 3339 with milliseconds.
- IDs: UUID strings for tasks and Cognito `sub` for users.
- Pagination: `limit` plus an opaque `cursor`; responses use `nextCursor`.
- Concurrency: mutable Task requests include `expectedVersion`.
- Errors: `{ "error": { "code", "message", "requestId", "details"? } }`.
- Request correlation: preserve a valid incoming `X-Request-Id` or generate one; return it in the response and structured logs.
- CORS development origin: exact `http://localhost:5173`.
- CORS hosted origin: the exact HTTPS Amplify domain emitted by deployment.
- Protected routes never use `Access-Control-Allow-Origin: *` and allow only required methods and headers.

## Retention and recovery

Initial values are deliberately finite and cost-aware:

| Data or telemetry | Initial choice | Reason |
|---|---|---|
| Lambda log groups | 14 days | Enough for lab diagnosis without indefinite storage. |
| API Gateway access and execution logs | 14 days | Aligns request investigations with Lambda logs. |
| SQS terminal-failure messages | 14 days | Maximum standard retention window for diagnosis and controlled replay. |
| Notification idempotency records | 7 days after completion | Covers realistic stream retries while bounding storage. |
| Incomplete idempotency processing lease | 5 minutes | Allows recovery after a crashed invocation. |
| DynamoDB point-in-time recovery | Enabled | Protects Tasks and Assignments from accidental writes or deletion; AWS maintains the rolling recovery window. |
| DynamoDB Streams | Service-managed 24 hours | Stream consumers and alarms must recover within the service window. |
| X-Ray traces | AWS-managed retention | Do not copy sensitive request bodies into annotations or metadata. |
| Application records | Until authorized teardown | Required for functional evidence; no hidden background deletion. |
| Cognito users | Until authorized teardown | Needed for identity and RBAC evidence. |
| Local evidence | Through grading and any required review | Preserve only reviewed, redacted proof. |

The Tasks and Assignments tables use on-demand billing, server-side encryption, point-in-time recovery, deletion protection during active lab work when the sandbox permits it, and streams as specified in the access-pattern design. The idempotency table uses TTL and on-demand billing. SQS uses server-side encryption.

Backups and evidence do not replace authorization for teardown. Before destruction, review the account, Region, current state, tagged resources, saved destroy plan, and preserved evidence.

## Logging and metrics

Every JSON log event contains a timestamp, severity, service name, environment, request or stream event ID, operation, result, and duration where applicable. Authorization denials use stable reason categories without logging raw tokens or disclosing protected resource data.

Do not log:

- authorization or refresh tokens;
- AWS credentials or signed requests;
- raw email bodies or verification codes;
- complete Cognito user objects;
- secrets, environment dumps, or Terraform values;
- unredacted request bodies that may contain internal task content.

Custom metrics use low-cardinality dimensions such as service, operation, environment, and result. Never use task IDs, user IDs, email addresses, request IDs, or error messages as metric dimensions.

Initial alarms cover API 5xx responses, Lambda errors and throttles, excessive duration, DynamoDB throttles, stream iterator age, and visible terminal-failure messages. Alarm thresholds will be adjusted only from measured sandbox behavior.

## Cost and scaling defaults

- No Lambda VPC attachment and therefore no NAT gateway.
- DynamoDB on-demand capacity; no provisioned read or write units.
- No Lambda provisioned concurrency initially.
- Reserved concurrency only if measurement shows it protects the sandbox or prevents a notification consumer from starving API handlers.
- Bounded Lambda memory, timeout, event batch size, retries, maximum record age, and log retention.
- API throttling below known sandbox concurrency limits with a documented load-test ceiling.
- Manual Amplify artifact deployment for the first sandbox release; no assumption of a connected remote repository.
- Local ignored Terraform state for the initial individual sandbox unless an approved remote backend becomes necessary.

## Change and evidence rules

- Verify identity, Region, permissions, quota, state, and plan before infrastructure mutation.
- Preserve command output only after success and redact sensitive values before adding it to evidence.
- Do not infer runtime success from configuration or unit tests.
- Treat SES sandbox restrictions and unavailable verified recipients as platform limitations to resolve or document honestly.
- Require explicit authorization before Terraform apply or destroy when the action will mutate the sandbox.

