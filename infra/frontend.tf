module "frontend_app" {
  source = "./modules/amplify-app"

  name           = local.name_prefix
  branch_name    = var.amplify_branch_name
  repository_url = var.amplify_repository_url
  access_token   = var.amplify_repository_access_token
  build_spec     = file("${path.root}/../amplify.yml")
  tags           = merge(local.common_tags, { Component = "frontend" })
}

module "frontend_branch" {
  source = "./modules/amplify-branch"

  app_id               = module.frontend_app.app_id
  branch_name          = var.amplify_branch_name
  aws_region           = var.aws_region
  cognito_user_pool_id = module.identity.user_pool_id
  cognito_client_id    = module.identity.client_id
  api_base_url         = module.api_gateway.base_url
  tags                 = merge(local.common_tags, { Component = "frontend" })
}
