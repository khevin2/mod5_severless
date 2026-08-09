variable "name" { type = string }
variable "hash_key" { type = string }
variable "range_key" {
  type    = string
  default = null
}
variable "attributes" {
  type = list(object({ name = string, type = string }))
}
variable "global_secondary_indexes" {
  type = list(object({
    name            = string
    hash_key        = string
    range_key       = string
    projection_type = string
  }))
  default = []
}
variable "stream_view_type" {
  type    = string
  default = null
}
variable "point_in_time_recovery" {
  type    = bool
  default = false
}
variable "ttl_attribute_name" {
  type    = string
  default = null
}
variable "deletion_protection_enabled" {
  type    = bool
  default = true
}
variable "tags" {
  type = map(string)
}
