variable "name_prefix" { type = string }
variable "environment" { type = string }
variable "api_name" { type = string }
variable "lambda_function_names" { type = map(string) }
variable "notification_function_names" { type = map(string) }
variable "notification_failure_queue_name" { type = string }
variable "tags" { type = map(string) }
