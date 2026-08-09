resource "aws_amplify_branch" "this" {
  app_id      = var.app_id
  branch_name = var.branch_name

  enable_auto_build = true
  framework         = "React"
  stage             = "PRODUCTION"
  ttl               = "5"

  environment_variables = {
    AMPLIFY_MONOREPO_APP_ROOT = "frontend"
    VITE_AWS_REGION           = var.aws_region
    VITE_COGNITO_USER_POOL_ID = var.cognito_user_pool_id
    VITE_COGNITO_CLIENT_ID    = var.cognito_client_id
    VITE_API_BASE_URL         = var.api_base_url
  }

  tags = var.tags
}
