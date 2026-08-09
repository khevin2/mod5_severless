data "archive_file" "task_api" {
  type        = "zip"
  source_dir  = "${path.root}/../backend"
  output_path = "${path.root}/.build/${local.name_prefix}-task-api.zip"
  excludes    = ["node_modules", "test", "scripts"]
}

resource "aws_lambda_function" "task_api" {
  function_name    = "${local.name_prefix}-task-api"
  role             = module.lambda_capabilities["task-api"].role_arn
  handler          = "task-api/index.handler"
  runtime          = "nodejs22.x"
  filename         = data.archive_file.task_api.output_path
  source_code_hash = data.archive_file.task_api.output_base64sha256
  timeout          = 30
  memory_size      = 256

  tracing_config {
    mode = "Active"
  }

  environment {
    variables = {
      TASKS_TABLE            = module.tasks_table.name
      ASSIGNMENTS_TABLE      = module.assignments_table.name
      TASKS_CREATED_AT_INDEX = "TasksByCreatedAt"
      MEMBER_TASKS_INDEX     = "MemberTasks"
      USER_POOL_ID           = module.identity.user_pool_id
      COGNITO_CLIENT_ID      = module.identity.client_id
      ENVIRONMENT            = var.environment
      ALLOWED_ORIGINS        = join(",", local.effective_allowed_origins)
    }
  }

  tags = merge(local.common_tags, { Component = "api" })

  depends_on = [module.lambda_log_groups]
}
resource "aws_iam_role_policy" "task_api_cognito" {
  name = "${local.name_prefix}-task-api-cognito"
  role = module.lambda_capabilities["task-api"].role_name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid      = "ValidateAndListMembers"
      Effect   = "Allow"
      Action   = ["cognito-idp:AdminGetUser", "cognito-idp:AdminListGroupsForUser", "cognito-idp:ListUsersInGroup"]
      Resource = module.identity.user_pool_arn
    }]
  })
}