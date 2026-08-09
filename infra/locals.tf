locals {
  project     = "serverless-task-manager"
  name_prefix = "${local.project}-${var.environment}"

  common_tags = {
    Project            = local.project
    Environment        = var.environment
    ManagedBy          = "Terraform"
    Course             = "AmaliTech-Serverless"
    Owner              = "AmaliTech-Learner"
    DataClassification = "Internal"
  }

  effective_allowed_origins = distinct(concat(var.allowed_origins, [module.frontend_app.branch_origin]))
  ses_sender_identity_arn   = "arn:${data.aws_partition.current.partition}:ses:${var.aws_region}:${data.aws_caller_identity.current.account_id}:identity/${var.ses_sender_email}"

  lambda_capabilities = {
    pre-signup = []

    post-confirmation = []

    task-api = [
      {
        sid = "ReadAndWriteTasks"
        actions = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
        ]
        resources = [module.tasks_table.arn]
      },
      {
        sid       = "QueryTasksByCreatedAt"
        actions   = ["dynamodb:Query"]
        resources = ["${module.tasks_table.arn}/index/TasksByCreatedAt"]
      },
      {
        sid = "ReadAndWriteAssignments"
        actions = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:Query",
          "dynamodb:BatchGetItem",
        ]
        resources = [
          module.assignments_table.arn,
          "${module.assignments_table.arn}/index/MemberTasks",
          module.tasks_table.arn,
        ]
      },
    ]

    assignment-notifier = [
      {
        sid = "ReadAssignmentStream"
        actions = [
          "dynamodb:DescribeStream",
          "dynamodb:GetRecords",
          "dynamodb:GetShardIterator",
          "dynamodb:ListStreams",
        ]
        resources = [module.assignments_table.stream_arn]
      },
      {
        sid = "ManageNotificationClaims"
        actions = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
        ]
        resources = [module.notification_idempotency_table.arn]
      },
      {
        sid       = "SendAssignmentEmails"
        actions   = ["ses:SendEmail"]
        resources = [local.ses_sender_identity_arn]
      },
      {
        sid       = "SendFailedStreamRecords"
        actions   = ["sqs:SendMessage"]
        resources = [aws_sqs_queue.notification_failures.arn]
      },
    ]

    status-notifier = [
      {
        sid = "ReadTaskStream"
        actions = [
          "dynamodb:DescribeStream",
          "dynamodb:GetRecords",
          "dynamodb:GetShardIterator",
          "dynamodb:ListStreams",
        ]
        resources = [module.tasks_table.stream_arn]
      },
      {
        sid = "ManageNotificationClaims"
        actions = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
        ]
        resources = [module.notification_idempotency_table.arn]
      },
      {
        sid       = "ReadTaskAssignments"
        actions   = ["dynamodb:Query"]
        resources = [module.assignments_table.arn]
      },
      {
        sid       = "SendStatusEmails"
        actions   = ["ses:SendEmail"]
        resources = [local.ses_sender_identity_arn]
      },
      {
        sid       = "SendFailedStreamRecords"
        actions   = ["sqs:SendMessage"]
        resources = [aws_sqs_queue.notification_failures.arn]
      },
    ]
  }
}
