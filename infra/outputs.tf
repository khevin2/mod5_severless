output "aws_region" {
  description = "AWS Region for deployment scripts and non-secret frontend configuration."
  value       = var.aws_region
}

output "environment" {
  description = "Deployed environment name."
  value       = var.environment
}

output "tasks_table" {
  description = "Tasks table identifiers required by API and notification deployment."
  value = {
    name       = module.tasks_table.name
    arn        = module.tasks_table.arn
    stream_arn = module.tasks_table.stream_arn
  }
}

output "assignments_table" {
  description = "Assignments table identifiers required by API and notification deployment."
  value = {
    name       = module.assignments_table.name
    arn        = module.assignments_table.arn
    stream_arn = module.assignments_table.stream_arn
  }
}

output "notification_idempotency_table" {
  description = "Idempotency table identifiers required by notification deployment."
  value = {
    name = module.notification_idempotency_table.name
    arn  = module.notification_idempotency_table.arn
  }
}

output "lambda_role_arns" {
  description = "Execution-role ARNs keyed by future Lambda capability."
  value       = { for capability, module in module.lambda_capabilities : capability => module.role_arn }
}

output "lambda_log_group_names" {
  description = "Finite-retention CloudWatch log groups keyed by future Lambda capability."
  value       = { for capability, module in module.lambda_log_groups : capability => module.name }
}

output "cognito" {
  description = "Non-secret Cognito configuration for the SPA and integration tests."
  value = {
    user_pool_id = module.identity.user_pool_id
    client_id    = module.identity.client_id
  }
}

output "api_gateway_authorizer_id" {
  description = "Cognito authorizer ID for protected API methods."
  value       = module.api_gateway.authorizer_id
}


output "api_base_url" {
  description = "Base URL for the deployed task API."
  value       = module.api_gateway.base_url
}

output "amplify_app_id" {
  description = "Amplify application ID used by the frontend deployment workflow."
  value       = module.frontend_app.app_id
}

output "amplify_branch_name" {
  description = "Amplify production branch used by the frontend deployment workflow."
  value       = module.frontend_branch.branch_name
}

output "amplify_frontend_url" {
  description = "Public URL of the Amplify-hosted frontend."
  value       = module.frontend_app.branch_origin
}
