data "aws_caller_identity" "current" {}

data "archive_file" "pre_signup" {
  type        = "zip"
  source_dir  = var.pre_signup_source_dir
  output_path = "${path.root}/.build/${var.pre_signup_function_name}.zip"
}

data "archive_file" "post_confirmation" {
  type        = "zip"
  source_dir  = var.post_confirmation_source_dir
  output_path = "${path.root}/.build/${var.post_confirmation_function_name}.zip"
}

resource "aws_lambda_function" "pre_signup" {
  function_name    = var.pre_signup_function_name
  role             = var.pre_signup_role_arn
  handler          = "index.handler"
  runtime          = "nodejs22.x"
  filename         = data.archive_file.pre_signup.output_path
  source_code_hash = data.archive_file.pre_signup.output_base64sha256
  timeout          = 10
  memory_size      = 128
  tracing_config { mode = "Active" }
  tags = var.tags
}

resource "aws_lambda_function" "post_confirmation" {
  function_name    = var.post_confirmation_function_name
  role             = var.post_confirmation_role_arn
  handler          = "index.handler"
  runtime          = "nodejs22.x"
  filename         = data.archive_file.post_confirmation.output_path
  source_code_hash = data.archive_file.post_confirmation.output_base64sha256
  timeout          = 10
  memory_size      = 128
  tracing_config { mode = "Active" }
  tags = var.tags
}

resource "aws_lambda_permission" "allow_cognito_pre_signup" {
  statement_id   = "AllowCognitoPreSignUpScoped"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.pre_signup.function_name
  principal      = "cognito-idp.amazonaws.com"
  source_account = data.aws_caller_identity.current.account_id
  source_arn     = aws_cognito_user_pool.this.arn

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_lambda_permission" "allow_cognito_post_confirmation" {
  statement_id   = "AllowCognitoPostConfirmationScoped"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.post_confirmation.function_name
  principal      = "cognito-idp.amazonaws.com"
  source_account = data.aws_caller_identity.current.account_id
  source_arn     = aws_cognito_user_pool.this.arn

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_cognito_user_pool" "this" {
  name                     = var.user_pool_name
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]
  password_policy {
    minimum_length                   = 12
    require_lowercase                = true
    require_numbers                  = true
    require_symbols                  = true
    require_uppercase                = true
    temporary_password_validity_days = 7
  }
  lambda_config {
    pre_sign_up       = aws_lambda_function.pre_signup.arn
    post_confirmation = aws_lambda_function.post_confirmation.arn
  }
  verification_message_template {
    default_email_option = "CONFIRM_WITH_CODE"
    email_subject        = "Confirm your Serverless Task Manager account"
    email_message        = "Your verification code is {####}."
  }
  tags = var.tags
}

resource "aws_iam_role_policy" "post_confirmation_group_membership" {
  name = "${var.post_confirmation_function_name}-group-membership"
  role = var.post_confirmation_role_name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid      = "AddConfirmedUsersToMembers"
      Effect   = "Allow"
      Action   = ["cognito-idp:AdminAddUserToGroup"]
      Resource = aws_cognito_user_pool.this.arn
    }]
  })
}

resource "aws_cognito_user_group" "admins" {
  name         = "Admins"
  user_pool_id = aws_cognito_user_pool.this.id
  precedence   = 1
}

resource "aws_cognito_user_group" "members" {
  name         = "Members"
  user_pool_id = aws_cognito_user_pool.this.id
  precedence   = 10
}

resource "aws_cognito_user_pool_client" "spa" {
  name                          = "${var.user_pool_name}-spa"
  user_pool_id                  = aws_cognito_user_pool.this.id
  generate_secret               = false
  prevent_user_existence_errors = "ENABLED"
  enable_token_revocation       = true
  supported_identity_providers  = ["COGNITO"]
  explicit_auth_flows           = ["ALLOW_USER_SRP_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]
}
