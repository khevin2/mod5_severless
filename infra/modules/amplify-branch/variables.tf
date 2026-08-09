variable "app_id" {
  type = string
}

variable "branch_name" {
  type = string
}

variable "aws_region" {
  type = string
}

variable "cognito_user_pool_id" {
  type = string
}

variable "cognito_client_id" {
  type = string
}

variable "api_base_url" {
  type = string
}

variable "tags" {
  type = map(string)
}
