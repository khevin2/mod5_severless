module "tasks_table" {
  source = "./modules/dynamodb-table"

  name                        = "${local.name_prefix}-tasks"
  hash_key                    = "taskId"
  stream_view_type            = "NEW_AND_OLD_IMAGES"
  point_in_time_recovery      = true
  deletion_protection_enabled = var.enable_deletion_protection
  attributes = [
    { name = "taskId", type = "S" },
    { name = "listKey", type = "S" },
    { name = "createdAtTaskId", type = "S" },
  ]
  global_secondary_indexes = [
    {
      name            = "TasksByCreatedAt"
      hash_key        = "listKey"
      range_key       = "createdAtTaskId"
      projection_type = "ALL"
    },
  ]

  tags = merge(local.common_tags, { Component = "data" })
}

module "assignments_table" {
  source = "./modules/dynamodb-table"

  name                        = "${local.name_prefix}-assignments"
  hash_key                    = "taskId"
  range_key                   = "userSub"
  stream_view_type            = "NEW_IMAGE"
  point_in_time_recovery      = true
  deletion_protection_enabled = var.enable_deletion_protection
  attributes = [
    { name = "taskId", type = "S" },
    { name = "userSub", type = "S" },
    { name = "assignedAtTaskId", type = "S" },
  ]
  global_secondary_indexes = [
    {
      name            = "MemberTasks"
      hash_key        = "userSub"
      range_key       = "assignedAtTaskId"
      projection_type = "ALL"
    },
  ]

  tags = merge(local.common_tags, { Component = "data" })
}

module "notification_idempotency_table" {
  source = "./modules/dynamodb-table"

  name                        = "${local.name_prefix}-notification-idempotency"
  hash_key                    = "idempotencyKey"
  ttl_attribute_name          = "expiresAt"
  point_in_time_recovery      = true
  deletion_protection_enabled = var.enable_deletion_protection
  attributes = [
    { name = "idempotencyKey", type = "S" },
  ]

  tags = merge(local.common_tags, { Component = "notifications" })
}

module "lambda_capabilities" {
  for_each = local.lambda_capabilities

  source = "./modules/lambda-capability"

  name              = "${local.name_prefix}-${each.key}"
  function_name     = "${local.name_prefix}-${each.key}"
  policy_statements = each.value
  tags              = merge(local.common_tags, { Component = "identity" })
}

module "lambda_log_groups" {
  for_each = toset(keys(local.lambda_capabilities))

  source = "./modules/log-group"

  name              = "/aws/lambda/${local.name_prefix}-${each.key}"
  retention_in_days = var.log_retention_days
  tags              = merge(local.common_tags, { Component = "observability" })
}
