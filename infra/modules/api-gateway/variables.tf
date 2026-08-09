variable "name" { type = string }
variable "authorizer_name" { type = string }
variable "user_pool_arn" { type = string }
variable "lambda_invoke_arn" { type = string }
variable "lambda_function_name" { type = string }
variable "stage_name" { type = string }
variable "cors_origin" { type = string }
variable "tags" { type = map(string) }
