module "identity" {
  source = "./modules/identity"

  user_pool_name                  = "${local.name_prefix}-users"
  pre_signup_function_name        = "${local.name_prefix}-pre-signup"
  pre_signup_role_arn             = module.lambda_capabilities["pre-signup"].role_arn
  post_confirmation_function_name = "${local.name_prefix}-post-confirmation"
  post_confirmation_role_arn      = module.lambda_capabilities["post-confirmation"].role_arn
  post_confirmation_role_name     = "${local.name_prefix}-post-confirmation"
  pre_signup_source_dir           = "${path.root}/../backend/pre-signup"
  post_confirmation_source_dir    = "${path.root}/../backend/post-confirmation"
  tags                            = merge(local.common_tags, { Component = "identity" })
}

module "api_gateway" {
  source               = "./modules/api-gateway"
  name                 = "${local.name_prefix}-api"
  authorizer_name      = "${local.name_prefix}-cognito"
  user_pool_arn        = module.identity.user_pool_arn
  lambda_invoke_arn    = aws_lambda_function.task_api.invoke_arn
  lambda_function_name = aws_lambda_function.task_api.function_name
  stage_name           = var.environment
  cors_origin          = module.frontend_app.branch_origin
  log_retention_days   = var.log_retention_days
  tags                 = merge(local.common_tags, { Component = "api" })
}
