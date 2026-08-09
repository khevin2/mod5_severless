# Frontend deployment

The SPA uses Cognito for identity and sends an ID token in the `Authorization` header for every API request. The values prefixed `VITE_` are included in the browser bundle, so they must be identifiers and URLs only; never set an AWS access key, secret, session token, or personal credential as an Amplify environment variable.

## Local setup

```bash
cd frontend
cp .env.example .env
# Fill only the non-secret Region, User Pool ID, User Pool client ID, and API URL.
npm install
npm run lint
npm run typecheck
npm run test
npm run build
```

## Amplify configuration

Connect this repository to an AWS Amplify app after the protected API has a deployed HTTPS stage URL. Configure the following values in the Amplify console's environment variables for the production branch:

| Variable | Source |
|---|---|
| `VITE_AWS_REGION` | Terraform output `aws_region` |
| `VITE_COGNITO_USER_POOL_ID` | Terraform output `cognito.user_pool_id` |
| `VITE_COGNITO_CLIENT_ID` | Terraform output `cognito.client_id` |
| `VITE_API_BASE_URL` | Deployed API Gateway HTTPS stage URL, including `/v1` |

Amplify runs the checks in `amplify.yml` before producing `dist/`. Before deployment, verify the API's CORS policy permits the Amplify domain and that every API method is integrated and protected by the Cognito authorizer.
