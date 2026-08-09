variable "name" { type = string }
variable "function_name" { type = string }
variable "policy_statements" {
  type = list(object({
    sid       = string
    actions   = list(string)
    resources = list(string)
  }))
  default = []
}
variable "tags" { type = map(string) }
