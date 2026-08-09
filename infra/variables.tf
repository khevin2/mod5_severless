variable "aws_region" {
  description = "Approved AWS Region for this sandbox deployment."
  type        = string
  default     = "eu-north-1"

  validation {
    condition     = var.aws_region == "eu-north-1"
    error_message = "This assignment is approved only for eu-north-1."
  }
}

variable "environment" {
  description = "Declared deployment environment."
  type        = string
  default     = "dev"

  validation {
    condition     = contains(["dev", "test"], var.environment)
    error_message = "Environment must be one of: dev, test."
  }
}

variable "enable_deletion_protection" {
  description = "Protect DynamoDB tables from accidental deletion during active lab work."
  type        = bool
  default     = true
}

variable "log_retention_days" {
  description = "Finite CloudWatch retention period for Lambda log groups."
  type        = number
  default     = 14

  validation {
    condition     = var.log_retention_days == 14
    error_message = "The approved initial Lambda log retention is 14 days."
  }
}

variable "ses_sender_email" {
  description = "SES-verified sender used by notification Lambdas."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.ses_sender_email))
    error_message = "ses_sender_email must be a valid email address verified in SES before apply."
  }
}

variable "allowed_origins" {
  description = "Exact browser origins allowed to call the protected API."
  type        = list(string)
  default     = ["http://localhost:5173"]

  validation {
    condition = length(var.allowed_origins) > 0 && alltrue([
      for origin in var.allowed_origins : origin != "*" && can(regex("^https?://[^/]+$", origin))
    ])
    error_message = "allowed_origins must contain exact HTTP(S) origins without paths and must not contain a wildcard."
  }
}
