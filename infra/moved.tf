moved {
  from = aws_cloudwatch_metric_alarm.api_server_errors
  to   = module.observability.aws_cloudwatch_metric_alarm.api_server_errors
}

moved {
  from = aws_cloudwatch_metric_alarm.lambda_errors
  to   = module.observability.aws_cloudwatch_metric_alarm.lambda_errors
}

moved {
  from = aws_cloudwatch_metric_alarm.lambda_throttles
  to   = module.observability.aws_cloudwatch_metric_alarm.lambda_throttles
}

moved {
  from = aws_cloudwatch_metric_alarm.notification_iterator_age
  to   = module.observability.aws_cloudwatch_metric_alarm.notification_iterator_age
}
