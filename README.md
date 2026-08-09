# Serverless Task Management System

A production-oriented, event-driven task management platform built on AWS managed services. The architecture provides explicit controls for authentication, authorization, data consistency, asynchronous notification delivery, observability, and elastic scaling without operating persistent application servers.

The application supports two roles:

- **Admins** create, edit, assign, and close tasks.
- **Members** see only their assigned tasks and can move them through permitted status transitions.

Authorization is enforced in the Lambda application layer as well as at API Gateway. Email notifications are produced asynchronously from committed DynamoDB changes, keeping the request path independent from SES availability.

## Architecture

![Serverless task management architecture](docs/diagrams/system-architecture.svg)

The React single-page application authenticates users through Amazon Cognito and sends a Cognito ID token to an API Gateway REST API. API Gateway validates the token with a Cognito User Pool authorizer, and the task Lambda applies role, ownership, input-validation, and optimistic-concurrency rules before accessing DynamoDB.

DynamoDB Streams trigger separate assignment and status notification Lambdas. These handlers use idempotency records, partial batch responses, bounded retries, and an encrypted SQS failure queue before sending email through SES. CloudWatch and X-Ray provide logs, metrics, alarms, and request tracing.

### Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, AWS Amplify libraries |
| API | Amazon API Gateway REST API, AWS Lambda (Node.js 22) |
| Identity | Amazon Cognito User Pools, `Admins` and `Members` groups |
| Data | Amazon DynamoDB, global secondary indexes, DynamoDB Streams |
| Notifications | Amazon SES, AWS Lambda, Amazon SQS |
| Observability | Amazon CloudWatch, AWS X-Ray |
| Infrastructure | Terraform with an S3 backend and DynamoDB state locking |
| Testing | Node.js test runner, Vitest, ESLint, TypeScript |

## Key engineering decisions

- Cognito identity claims are the source of user identity; client-supplied identity is never trusted.
- Admin and Member permissions are checked by the backend, not only hidden in the UI.
- DynamoDB access is query-first and uses documented keys and indexes instead of planned table scans.
- Assignment writes are conditional, and task updates require an `expectedVersion` to prevent stale writes.
- Notification handlers are idempotent and report individual failed stream records for safe retries.
- The API never waits for SES; notification delivery begins only after DynamoDB commits a change.
- Exact CORS origins are configured explicitly. Wildcard origins are rejected by Terraform validation.
- The design avoids Lambda VPC attachments, NAT gateways, EC2, and permanently provisioned application servers.

More detail is available in the [architecture and security design](docs/architecture.md), [OpenAPI contract](docs/api/openapi.yaml), and [DynamoDB access patterns](docs/data-access-patterns.md).

## Repository structure

```text
.
├── backend/        Lambda handlers, shared services, and automated tests
├── frontend/       React and TypeScript single-page application
├── infra/          Main Terraform root and reusable modules
│   └── backend/    Independent S3 state-backend bootstrap root
├── docs/           Architecture, API, data, and design documentation
├── evidence/       Reviewed and redacted validation evidence
└── scripts/        Reserved for repository-level automation
```

Generated dependencies, frontend builds, Terraform state, saved plans, local environment files, credentials, and temporary evidence are excluded through [`.gitignore`](.gitignore).

## Prerequisites

The following tooling and AWS capabilities are required:

- An AWS account with permission to provision the resources defined in `infra/`.
- AWS CLI v2 authenticated to the intended account.
- Terraform `1.15.x`.
- Node.js 22 and npm.
- Bash for the documented commands.
- An SES sender identity verified in `eu-north-1`.
- Two approved test email addresses under `amalitech.com` or `amalitechtraining.org` for the Admin and Member workflows.
- `jq` and GitHub CLI for extracting Terraform outputs and authorizing the initial Amplify repository connection.
- Access to the configured GitHub repository through the AWS Amplify GitHub App.

The deployment is constrained to `eu-north-1`. When SES sandbox restrictions apply, both sender and recipient identities must be verified before notification workflows can be validated.

> **Cost and security:** Terraform creates billable AWS resources. Use the intended AWS account, review every saved plan, and never commit AWS credentials, passwords, Cognito tokens, verification codes, personal email addresses, Terraform state, or plan files.

## Deployment and verification

This procedure provides a reproducible path from local validation to infrastructure deployment, identity bootstrap, frontend execution, and deployed API verification.

### 1. Clone the repository and verify the AWS context

```bash
git clone <repository-url>
cd mod5_severless

aws sts get-caller-identity
aws configure get region
aws sesv2 get-account --region eu-north-1
aws sesv2 list-email-identities --region eu-north-1
```

The configured Region must be `eu-north-1`, and the SES sender used below must appear as a verified identity.

### 2. Install dependencies and run local checks

```bash
cd backend
npm ci
npm test

cd ../frontend
npm ci
npm run lint
npm run typecheck
npm test
npm run build

cd ..
```

These checks require no AWS resources and should pass before deployment.

### 3. Create the remote Terraform state backend

The state backend is an independent Terraform root because an S3 backend cannot store its own state before the bucket exists.

```bash
cd infra/backend
terraform fmt -check -recursive
terraform init -input=false
terraform validate
terraform plan -out=backend.tfplan
terraform show backend.tfplan
```

Review the plan, confirm that it targets the intended AWS account, and apply that exact plan:

```bash
terraform apply backend.tfplan
terraform output -raw main_backend_hcl > ../backend.hcl
```

The generated `infra/backend.hcl` contains non-secret backend settings and is ignored by Git. Keep the local state in `infra/backend/` safe because it manages the backend resources themselves.

### 4. Plan and deploy the application infrastructure

Set the verified SES sender without writing the address to the repository. For the first GitHub connection only, install the [AWS Amplify GitHub App for `eu-north-1`](https://github.com/apps/aws-amplify-eu-north-1/installations/new) for this repository, then generate a GitHub personal access token with only the `admin:repo_hook` scope and provide it interactively:

```bash
cd ..
read -r -p "Verified SES sender: " SES_SENDER_EMAIL

# First repository connection only; do not use `gh auth token` here.
read -rs -p "One-time Amplify GitHub PAT: " AMPLIFY_GITHUB_PAT
echo
export TF_VAR_amplify_repository_access_token="${AMPLIFY_GITHUB_PAT}"
unset AMPLIFY_GITHUB_PAT
```

Then initialize, validate, and save a reviewed plan:

```bash

terraform fmt -check -recursive
terraform init -input=false -backend-config=backend.hcl
terraform validate
terraform plan \
  -var="ses_sender_email=${SES_SENDER_EMAIL}" \
  -out=tfplan
terraform show tfplan
```

Review the saved plan before applying it:

```bash
terraform apply tfplan
terraform output
unset TF_VAR_amplify_repository_access_token
```

Do not reuse an old plan after configuration, credentials, Region, or state changes. Create and review a new plan instead.

### 5. Bootstrap Admin and Member validation identities

Read the deployed Cognito identifiers:

```bash
export AWS_REGION=eu-north-1
export USER_POOL_ID="$(terraform output -json cognito | jq -r .user_pool_id)"
export COGNITO_CLIENT_ID="$(terraform output -json cognito | jq -r .client_id)"
```

Create each approved organizational user without placing its password in a file:

```bash
read -r -p "User email: " USER_EMAIL
read -rs -p "User password: " USER_PASSWORD
echo

aws cognito-idp sign-up \
  --region "$AWS_REGION" \
  --client-id "$COGNITO_CLIENT_ID" \
  --username "$USER_EMAIL" \
  --password "$USER_PASSWORD" \
  --user-attributes Name=email,Value="$USER_EMAIL"

read -r -p "Email confirmation code: " CONFIRMATION_CODE
aws cognito-idp confirm-sign-up \
  --region "$AWS_REGION" \
  --client-id "$COGNITO_CLIENT_ID" \
  --username "$USER_EMAIL" \
  --confirmation-code "$CONFIRMATION_CODE"
```

Repeat the commands for the second user. The Post Confirmation trigger adds confirmed users to `Members`. Promote only the intended Admin account:

```bash
export ADMIN_EMAIL="<confirmed-admin-email>"

aws cognito-idp admin-add-user-to-group \
  --region "$AWS_REGION" \
  --user-pool-id "$USER_POOL_ID" \
  --username "$ADMIN_EMAIL" \
  --group-name Admins

aws cognito-idp admin-list-groups-for-user \
  --region "$AWS_REGION" \
  --user-pool-id "$USER_POOL_ID" \
  --username "$ADMIN_EMAIL"
```

The Admin should belong to both `Admins` and `Members`; the second test user should belong only to `Members`.

### 6. Deploy the current frontend configuration to Amplify

Terraform connects the Amplify app to the configured GitHub repository, manages the `main` branch, adds the Amplify origin to the API allowlist, and supplies the current API Gateway and Cognito values as branch environment variables. The checked-in [`amplify.yml`](amplify.yml) runs the frontend quality gates and production build from the `frontend/` application root.

If an Amplify app and `main` branch were created manually before Terraform management, adopt them once before planning:

```bash
terraform import module.frontend_app.aws_amplify_app.this <existing-app-id>
terraform import module.frontend_branch.aws_amplify_branch.this <existing-app-id>/main
```

The personal access token is required only when the repository is connected for the first time. Supply it through `TF_VAR_amplify_repository_access_token`, unset it after the apply, and never write it to a `.tfvars` file. After the reviewed Terraform apply, push changes to `main`:

```bash
git push origin main
```

Amplify automatically runs the repository build and atomically releases the `dist/` artifact. If an infrastructure-only change updates a build-time `VITE_*` value without a new commit, start a release build from the connected branch:

```bash
aws amplify start-job \
  --app-id "$(terraform -chdir=infra output -raw amplify_app_id)" \
  --branch-name "$(terraform -chdir=infra output -raw amplify_branch_name)" \
  --job-type RELEASE
```

Inspect the synchronized values with `terraform -chdir=infra output` and monitor the build in Amplify Hosting before browser verification.

### 7. Configure and run the frontend locally

Copy the public configuration template:

```bash
cd ../frontend
cp .env.example .env
```

Populate `.env` with the non-secret Terraform outputs:

```dotenv
VITE_AWS_REGION=eu-north-1
VITE_COGNITO_USER_POOL_ID=<cognito.user_pool_id>
VITE_COGNITO_CLIENT_ID=<cognito.client_id>
VITE_API_BASE_URL=<api_base_url>
```

`VITE_API_BASE_URL` already includes `/v1`. Start the development server:

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173), sign in with either confirmed user, and verify the role-specific workflow. The default Terraform CORS configuration permits this local origin.

### 8. Run the deployed integration checks

The integration script verifies authentication failures, CORS, Admin/Member authorization, assignment visibility, duplicate protection, status transitions, stale-update rejection, and task closure.

Use a separate terminal and keep passwords out of tracked files:

```bash
cd backend
export API_BASE_URL="$(terraform -chdir=../infra output -raw api_base_url)"
export COGNITO_USER_POOL_ID="$(terraform -chdir=../infra output -json cognito | jq -r .user_pool_id)"
export COGNITO_CLIENT_ID="$(terraform -chdir=../infra output -json cognito | jq -r .client_id)"
export ADMIN_EMAIL="<confirmed-admin-email>"
export MEMBER_EMAIL="<confirmed-member-email>"
read -rs -p "Admin password: " ADMIN_PASSWORD && export ADMIN_PASSWORD && echo
read -rs -p "Member password: " MEMBER_PASSWORD && export MEMBER_PASSWORD && echo

npm run test:integration
unset ADMIN_PASSWORD MEMBER_PASSWORD
```

The script creates validation tasks and assignments in the deployed environment and may trigger SES notifications.

## Operations reference

### Local quality gate

```bash
(cd backend && npm test)
(cd frontend && npm run lint && npm run typecheck && npm test && npm run build)
(cd infra && terraform fmt -check -recursive && terraform validate)
```

### Inspect deployed outputs

```bash
terraform -chdir=infra output
terraform -chdir=infra output -raw api_base_url
terraform -chdir=infra output -json cognito
```

### Bounded read-only performance test

The performance script issues authenticated `GET /v1/tasks` requests only. Its defaults are 20 requests with concurrency 5; hard limits are 100 requests and concurrency 10.

```bash
cd backend
export API_BASE_URL="$(terraform -chdir=../infra output -raw api_base_url)"
export AUTH_TOKEN="<unexpired-cognito-id-token>"
export PHASE8_REQUESTS=20
export PHASE8_CONCURRENCY=5
npm run test:performance
unset AUTH_TOKEN
```

A high-latency response alone does not establish a cold start. Confirm initialization duration from the corresponding Lambda `REPORT` log or CloudWatch metric window.

### Performance validation results

The bounded workload was executed on 2026-08-06 with Node.js `v24.18.0` under WSL. Non-interactive shells used `export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:$PATH"` to expose the runtime.

- The first request after the task Lambda code deployment took 1,957 ms end to end. Its Lambda `REPORT` entry recorded 476.87 ms of initialization, so it was a confirmed new execution environment. It was not the separate 15-minute inactivity test, which remains outstanding.
- Ten sequential warm requests all returned HTTP 200: 244 ms p50 and 657 ms p95.
- Twenty read-only requests at concurrency 5 all returned HTTP 200: 249 ms p50 and 1,123 ms p95.
- CloudWatch recorded zero API 5xx responses, zero Lambda errors, zero Lambda throttles, and maximum Lambda concurrency 4 in the measurement window.
- DynamoDB p95 service latency was 2.545 ms for task `BatchGetItem` and 34.35-36.02 ms for assignment `Query`. Capacity was recorded for both tables; read/write throttle metrics emitted no datapoints in this window.
- Stream iterator age was approximately 6.3 seconds. The assignment notifier later exposed an invalid partial-batch identifier, which was corrected to return the DynamoDB sequence number and verified against the deployed Lambda.

The Lambda REPORT data showed 120 MB peak use with 256 MB configured and a 583.43 ms maximum function duration with a 30-second timeout. The existing memory and timeout settings were retained. Reserved and provisioned concurrency were not introduced because the measured workload produced no failures or throttling and did not justify the additional cost.

The reviewed evidence is in [`evidence/phase8-performance.json`](evidence/phase8-performance.json), [`evidence/phase8-integration.txt`](evidence/phase8-integration.txt), [`evidence/phase8-lambda-reports.txt`](evidence/phase8-lambda-reports.txt), [`evidence/phase8-cloudwatch-metrics.json`](evidence/phase8-cloudwatch-metrics.json), and [`evidence/phase8-run-metadata.json`](evidence/phase8-run-metadata.json).

## Observability

The deployment provides structured CloudWatch logs, API and Lambda metrics, X-Ray tracing, and alarms for API failures, Lambda errors and throttles, stream lag, and visible messages in the notification failure queue.

For a failed request, start with its correlation ID in API Gateway and Lambda logs, then inspect the matching X-Ray trace. For notification failures, inspect the stream handler's partial-batch result, iterator age, retry history, and SQS failure queue before replaying an understood event.

## Teardown

Export required operational evidence and backups before teardown. The DynamoDB tables have deletion protection enabled by default, so disable it through a reviewed Terraform change before creating the destroy plan.

From `infra/`:

```bash
read -r -p "Verified SES sender used for this deployment: " SES_SENDER_EMAIL

terraform plan \
  -var="ses_sender_email=${SES_SENDER_EMAIL}" \
  -var="enable_deletion_protection=false" \
  -out=disable-protection.tfplan
terraform show disable-protection.tfplan
terraform apply disable-protection.tfplan

terraform plan -destroy \
  -var="ses_sender_email=${SES_SENDER_EMAIL}" \
  -var="enable_deletion_protection=false" \
  -out=destroy.tfplan
terraform show destroy.tfplan
terraform apply destroy.tfplan
terraform state list
```

`terraform state list` should return no main-stack resources. Only then remove the separate state backend:

```bash
cd backend
terraform plan -destroy -out=backend-destroy.tfplan
terraform show backend-destroy.tfplan
terraform apply backend-destroy.tfplan
```

Destroy only the resources represented by the reviewed plans and Terraform state.

## Additional documentation

- [Architecture and security design](docs/architecture.md)
- [OpenAPI 3.1 contract](docs/api/openapi.yaml)
- [DynamoDB access patterns](docs/data-access-patterns.md)
- [Identity bootstrap notes](docs/identity-bootstrap.md)
- [Project conventions](docs/project-conventions.md)
- [Design review](docs/design-review.md)
- [Editable draw.io architecture](docs/diagrams/system-architecture.drawio)
- [Evidence index](evidence/README.md)

## Operational constraints

- SES is in sandbox mode, so live email delivery is limited to verified identities.
- Amplify uses a Terraform-managed GitHub connection, branch environment variables, and the checked-in build specification. The one-time repository token must remain ephemeral and untracked.
- Deployment and integration verification create AWS resources and validation data and therefore require an authorized AWS account.

## License

This project is licensed under the [MIT License](LICENSE).
