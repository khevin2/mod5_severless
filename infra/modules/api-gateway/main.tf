resource "aws_api_gateway_rest_api" "this" {
  name        = var.name
  description = "Serverless Task Manager protected REST API."
  endpoint_configuration { types = ["REGIONAL"] }
  tags = var.tags
}

resource "aws_api_gateway_authorizer" "cognito" {
  name            = var.authorizer_name
  rest_api_id     = aws_api_gateway_rest_api.this.id
  type            = "COGNITO_USER_POOLS"
  provider_arns   = [var.user_pool_arn]
  identity_source = "method.request.header.Authorization"
}

resource "aws_api_gateway_resource" "v1" {
  rest_api_id = aws_api_gateway_rest_api.this.id
  parent_id   = aws_api_gateway_rest_api.this.root_resource_id
  path_part   = "v1"
}

resource "aws_api_gateway_resource" "members" {
  rest_api_id = aws_api_gateway_rest_api.this.id
  parent_id   = aws_api_gateway_resource.v1.id
  path_part   = "members"
}

resource "aws_api_gateway_resource" "tasks" {
  rest_api_id = aws_api_gateway_rest_api.this.id
  parent_id   = aws_api_gateway_resource.v1.id
  path_part   = "tasks"
}

resource "aws_api_gateway_resource" "task" {
  rest_api_id = aws_api_gateway_rest_api.this.id
  parent_id   = aws_api_gateway_resource.tasks.id
  path_part   = "{taskId}"
}

resource "aws_api_gateway_resource" "assignments" {
  rest_api_id = aws_api_gateway_rest_api.this.id
  parent_id   = aws_api_gateway_resource.task.id
  path_part   = "assignments"
}

resource "aws_api_gateway_resource" "status" {
  rest_api_id = aws_api_gateway_rest_api.this.id
  parent_id   = aws_api_gateway_resource.task.id
  path_part   = "status"
}

resource "aws_api_gateway_resource" "close" {
  rest_api_id = aws_api_gateway_rest_api.this.id
  parent_id   = aws_api_gateway_resource.task.id
  path_part   = "close"
}

locals {
  protected_routes = {
    members_get      = { resource_id = aws_api_gateway_resource.members.id, method = "GET" }
    tasks_get        = { resource_id = aws_api_gateway_resource.tasks.id, method = "GET" }
    tasks_post       = { resource_id = aws_api_gateway_resource.tasks.id, method = "POST" }
    task_get         = { resource_id = aws_api_gateway_resource.task.id, method = "GET" }
    task_patch       = { resource_id = aws_api_gateway_resource.task.id, method = "PATCH" }
    assignments_get  = { resource_id = aws_api_gateway_resource.assignments.id, method = "GET" }
    assignments_post = { resource_id = aws_api_gateway_resource.assignments.id, method = "POST" }
    status_patch     = { resource_id = aws_api_gateway_resource.status.id, method = "PATCH" }
    close_post       = { resource_id = aws_api_gateway_resource.close.id, method = "POST" }
  }
  cors_resources = {
    members     = aws_api_gateway_resource.members.id
    tasks       = aws_api_gateway_resource.tasks.id
    task        = aws_api_gateway_resource.task.id
    assignments = aws_api_gateway_resource.assignments.id
    status      = aws_api_gateway_resource.status.id
    close       = aws_api_gateway_resource.close.id
  }
}

resource "aws_api_gateway_method" "protected" {
  for_each = local.protected_routes

  rest_api_id   = aws_api_gateway_rest_api.this.id
  resource_id   = each.value.resource_id
  http_method   = each.value.method
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "protected" {
  for_each = local.protected_routes

  rest_api_id             = aws_api_gateway_rest_api.this.id
  resource_id             = aws_api_gateway_method.protected[each.key].resource_id
  http_method             = aws_api_gateway_method.protected[each.key].http_method
  integration_http_method = "POST"
  type                    = "AWS_PROXY"
  uri                     = var.lambda_invoke_arn
}

resource "aws_api_gateway_method" "cors" {
  for_each = local.cors_resources

  rest_api_id   = aws_api_gateway_rest_api.this.id
  resource_id   = each.value
  http_method   = "OPTIONS"
  authorization = "NONE"
}

resource "aws_api_gateway_integration" "cors" {
  for_each = local.cors_resources

  rest_api_id             = aws_api_gateway_rest_api.this.id
  resource_id             = aws_api_gateway_method.cors[each.key].resource_id
  http_method             = aws_api_gateway_method.cors[each.key].http_method
  integration_http_method = "POST"
  type                    = "AWS_PROXY"
  uri                     = var.lambda_invoke_arn
}

resource "aws_lambda_permission" "api_gateway" {
  statement_id  = "AllowApiGatewayInvoke"
  action        = "lambda:InvokeFunction"
  function_name = var.lambda_function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_api_gateway_rest_api.this.execution_arn}/*/*"
}

resource "aws_api_gateway_gateway_response" "default_4xx" {
  rest_api_id   = aws_api_gateway_rest_api.this.id
  response_type = "DEFAULT_4XX"
  response_templates = {
    "application/json" = "{\"message\":$context.error.messageString}"
  }
  response_parameters = {
    "gatewayresponse.header.Access-Control-Allow-Origin"  = "'${var.cors_origin}'"
    "gatewayresponse.header.Access-Control-Allow-Headers" = "'Authorization,Content-Type,X-Request-Id'"
    "gatewayresponse.header.Vary"                         = "'Origin'"
  }
}

resource "aws_api_gateway_gateway_response" "default_5xx" {
  rest_api_id   = aws_api_gateway_rest_api.this.id
  response_type = "DEFAULT_5XX"
  response_templates = {
    "application/json" = "{\"message\":$context.error.messageString}"
  }
  response_parameters = {
    "gatewayresponse.header.Access-Control-Allow-Origin"  = "'${var.cors_origin}'"
    "gatewayresponse.header.Access-Control-Allow-Headers" = "'Authorization,Content-Type,X-Request-Id'"
    "gatewayresponse.header.Vary"                         = "'Origin'"
  }
}

resource "aws_api_gateway_deployment" "this" {
  rest_api_id = aws_api_gateway_rest_api.this.id

  triggers = {
    redeployment = sha1(jsonencode({
      protected = [for integration in aws_api_gateway_integration.protected : integration.id]
      cors      = [for integration in aws_api_gateway_integration.cors : integration.id]
      lambda    = var.lambda_invoke_arn
    }))
  }

  lifecycle { create_before_destroy = true }

  depends_on = [aws_api_gateway_integration.protected, aws_api_gateway_integration.cors]
}

resource "aws_api_gateway_stage" "this" {
  deployment_id        = aws_api_gateway_deployment.this.id
  rest_api_id          = aws_api_gateway_rest_api.this.id
  stage_name           = var.stage_name
  xray_tracing_enabled = true
  tags                 = var.tags
}
