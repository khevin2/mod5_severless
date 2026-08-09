data "archive_file" "notification_handlers" {
  type        = "zip"
  source_dir  = "${path.root}/../backend"
  output_path = "${path.root}/.build/${local.name_prefix}-notification-handlers.zip"
  excludes    = ["node_modules", "src", "test"]
}

resource "aws_sqs_queue" "notification_failures" {
  name                      = "${local.name_prefix}-notification-failures"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
  tags                      = merge(local.common_tags, { Component = "notifications" })
}

resource "aws_iam_role_policy" "notification_cognito_reads" {
  for_each = toset(["assignment-notifier", "status-notifier"])

  name = "${local.name_prefix}-${each.key}-cognito-reads"
  role = module.lambda_capabilities[each.key].role_name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["cognito-idp:AdminGetUser", "cognito-idp:ListUsersInGroup"]
      Resource = module.identity.user_pool_arn
    }]
  })
}

resource "aws_lambda_function" "assignment_notifier" {
  function_name    = "${local.name_prefix}-assignment-notifier"
  role             = module.lambda_capabilities["assignment-notifier"].role_arn
  handler          = "assignment-notifier/index.handler"
  runtime          = "nodejs22.x"
  filename         = data.archive_file.notification_handlers.output_path
  source_code_hash = data.archive_file.notification_handlers.output_base64sha256
  timeout          = 30
  memory_size      = 256
  tracing_config { mode = "Active" }
  environment { variables = { USER_POOL_ID = module.identity.user_pool_id, ASSIGNMENTS_TABLE = module.assignments_table.name, IDEMPOTENCY_TABLE = module.notification_idempotency_table.name, SES_SENDER_EMAIL = var.ses_sender_email } }
  tags = merge(local.common_tags, { Component = "notifications" })
}

resource "aws_lambda_function" "status_notifier" {
  function_name    = "${local.name_prefix}-status-notifier"
  role             = module.lambda_capabilities["status-notifier"].role_arn
  handler          = "status-notifier/index.handler"
  runtime          = "nodejs22.x"
  filename         = data.archive_file.notification_handlers.output_path
  source_code_hash = data.archive_file.notification_handlers.output_base64sha256
  timeout          = 30
  memory_size      = 256
  tracing_config { mode = "Active" }
  environment { variables = { USER_POOL_ID = module.identity.user_pool_id, ASSIGNMENTS_TABLE = module.assignments_table.name, IDEMPOTENCY_TABLE = module.notification_idempotency_table.name, SES_SENDER_EMAIL = var.ses_sender_email } }
  tags = merge(local.common_tags, { Component = "notifications" })
}

resource "aws_lambda_event_source_mapping" "assignment_notifications" {
  event_source_arn               = module.assignments_table.stream_arn
  function_name                  = aws_lambda_function.assignment_notifier.arn
  starting_position              = "LATEST"
  batch_size                     = 10
  function_response_types        = ["ReportBatchItemFailures"]
  bisect_batch_on_function_error = true
  maximum_retry_attempts         = 3
  maximum_record_age_in_seconds  = 3600
  destination_config {
    on_failure {
      destination_arn = aws_sqs_queue.notification_failures.arn
    }
  }
  filter_criteria {
    filter {
      pattern = jsonencode({ eventName = ["INSERT"] })
    }
  }
}

resource "aws_lambda_event_source_mapping" "status_notifications" {
  event_source_arn               = module.tasks_table.stream_arn
  function_name                  = aws_lambda_function.status_notifier.arn
  starting_position              = "LATEST"
  batch_size                     = 10
  function_response_types        = ["ReportBatchItemFailures"]
  bisect_batch_on_function_error = true
  maximum_retry_attempts         = 3
  maximum_record_age_in_seconds  = 3600
  destination_config {
    on_failure {
      destination_arn = aws_sqs_queue.notification_failures.arn
    }
  }
  filter_criteria {
    filter {
      pattern = jsonencode({ eventName = ["MODIFY"] })
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "notification_failure_queue" {
  alarm_name          = "${local.name_prefix}-notification-failure-queue"
  alarm_description   = "Notification stream records reached the terminal failure queue."
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  dimensions          = { QueueName = aws_sqs_queue.notification_failures.name }
  treat_missing_data  = "notBreaching"
  tags                = merge(local.common_tags, { Component = "observability" })
}
