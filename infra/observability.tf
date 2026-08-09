module "observability" {
  source = "./modules/observability"

  name_prefix                     = local.name_prefix
  environment                     = var.environment
  api_name                        = module.api_gateway.api_name
  lambda_function_names           = { task_api = aws_lambda_function.task_api.function_name, assignment_notifier = aws_lambda_function.assignment_notifier.function_name, status_notifier = aws_lambda_function.status_notifier.function_name }
  notification_function_names     = { assignment = aws_lambda_function.assignment_notifier.function_name, status = aws_lambda_function.status_notifier.function_name }
  notification_failure_queue_name = aws_sqs_queue.notification_failures.name
  tags                            = merge(local.common_tags, { Component = "observability" })
}
