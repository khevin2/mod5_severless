#!/usr/bin/env bash
set -euo pipefail

: "${PHASE8_FROM:?Set PHASE8_FROM to the ISO-8601 start of the measurement window.}"
: "${PHASE8_TO:?Set PHASE8_TO to the ISO-8601 end of the measurement window.}"
: "${AWS_REGION:?Set AWS_REGION to the deployed Region.}"
: "${TASKS_TABLE:?Set TASKS_TABLE from Terraform output.}"
: "${ASSIGNMENTS_TABLE:?Set ASSIGNMENTS_TABLE from Terraform output.}"
: "${TASK_API_FUNCTION:?Set TASK_API_FUNCTION to the deployed task API Lambda name.}"
: "${ASSIGNMENT_NOTIFIER_FUNCTION:?Set ASSIGNMENT_NOTIFIER_FUNCTION to the deployed assignment notifier Lambda name.}"
: "${STATUS_NOTIFIER_FUNCTION:?Set STATUS_NOTIFIER_FUNCTION to the deployed status notifier Lambda name.}"
: "${OUT:?Set OUT to a redacted JSON evidence path outside submitted documentation.}"

command -v aws >/dev/null || { echo 'AWS CLI is required.' >&2; exit 1; }
mkdir -p "$(dirname "$OUT")"

aws cloudwatch get-metric-data \
  --region "$AWS_REGION" \
  --start-time "$PHASE8_FROM" \
  --end-time "$PHASE8_TO" \
  --scan-by TimestampAscending \
  --metric-data-queries "$(cat <<JSON
[
  {"Id":"api_latency","MetricStat":{"Metric":{"Namespace":"AWS/ApiGateway","MetricName":"Latency","Dimensions":[{"Name":"ApiName","Value":"serverless-task-manager-dev-api"},{"Name":"Stage","Value":"dev"}]},"Period":60,"Stat":"p95"},"ReturnData":true},
  {"Id":"api_5xx","MetricStat":{"Metric":{"Namespace":"AWS/ApiGateway","MetricName":"5XXError","Dimensions":[{"Name":"ApiName","Value":"serverless-task-manager-dev-api"},{"Name":"Stage","Value":"dev"}]},"Period":60,"Stat":"Sum"},"ReturnData":true},
  {"Id":"task_duration","MetricStat":{"Metric":{"Namespace":"AWS/Lambda","MetricName":"Duration","Dimensions":[{"Name":"FunctionName","Value":"$TASK_API_FUNCTION"}]},"Period":60,"Stat":"p95"},"ReturnData":true},
  {"Id":"task_errors","MetricStat":{"Metric":{"Namespace":"AWS/Lambda","MetricName":"Errors","Dimensions":[{"Name":"FunctionName","Value":"$TASK_API_FUNCTION"}]},"Period":60,"Stat":"Sum"},"ReturnData":true},
  {"Id":"task_throttles","MetricStat":{"Metric":{"Namespace":"AWS/Lambda","MetricName":"Throttles","Dimensions":[{"Name":"FunctionName","Value":"$TASK_API_FUNCTION"}]},"Period":60,"Stat":"Sum"},"ReturnData":true},
  {"Id":"task_concurrency","MetricStat":{"Metric":{"Namespace":"AWS/Lambda","MetricName":"ConcurrentExecutions","Dimensions":[{"Name":"FunctionName","Value":"$TASK_API_FUNCTION"}]},"Period":60,"Stat":"Maximum"},"ReturnData":true},
  {"Id":"tasks_batch_get_latency","MetricStat":{"Metric":{"Namespace":"AWS/DynamoDB","MetricName":"SuccessfulRequestLatency","Dimensions":[{"Name":"TableName","Value":"$TASKS_TABLE"},{"Name":"Operation","Value":"BatchGetItem"}]},"Period":60,"Stat":"p95"},"ReturnData":true},
  {"Id":"tasks_read_capacity","MetricStat":{"Metric":{"Namespace":"AWS/DynamoDB","MetricName":"ConsumedReadCapacityUnits","Dimensions":[{"Name":"TableName","Value":"$TASKS_TABLE"}]},"Period":60,"Stat":"Sum"},"ReturnData":true},
  {"Id":"tasks_read_throttles","MetricStat":{"Metric":{"Namespace":"AWS/DynamoDB","MetricName":"ReadThrottleEvents","Dimensions":[{"Name":"TableName","Value":"$TASKS_TABLE"}]},"Period":60,"Stat":"Sum"},"ReturnData":true},
  {"Id":"tasks_write_capacity","MetricStat":{"Metric":{"Namespace":"AWS/DynamoDB","MetricName":"ConsumedWriteCapacityUnits","Dimensions":[{"Name":"TableName","Value":"$TASKS_TABLE"}]},"Period":60,"Stat":"Sum"},"ReturnData":true},
  {"Id":"tasks_write_throttles","MetricStat":{"Metric":{"Namespace":"AWS/DynamoDB","MetricName":"WriteThrottleEvents","Dimensions":[{"Name":"TableName","Value":"$TASKS_TABLE"}]},"Period":60,"Stat":"Sum"},"ReturnData":true},
  {"Id":"assignments_query_latency","MetricStat":{"Metric":{"Namespace":"AWS/DynamoDB","MetricName":"SuccessfulRequestLatency","Dimensions":[{"Name":"TableName","Value":"$ASSIGNMENTS_TABLE"},{"Name":"Operation","Value":"Query"}]},"Period":60,"Stat":"p95"},"ReturnData":true},
  {"Id":"assignments_read_capacity","MetricStat":{"Metric":{"Namespace":"AWS/DynamoDB","MetricName":"ConsumedReadCapacityUnits","Dimensions":[{"Name":"TableName","Value":"$ASSIGNMENTS_TABLE"}]},"Period":60,"Stat":"Sum"},"ReturnData":true},
  {"Id":"assignments_read_throttles","MetricStat":{"Metric":{"Namespace":"AWS/DynamoDB","MetricName":"ReadThrottleEvents","Dimensions":[{"Name":"TableName","Value":"$ASSIGNMENTS_TABLE"}]},"Period":60,"Stat":"Sum"},"ReturnData":true},
  {"Id":"assignments_write_capacity","MetricStat":{"Metric":{"Namespace":"AWS/DynamoDB","MetricName":"ConsumedWriteCapacityUnits","Dimensions":[{"Name":"TableName","Value":"$ASSIGNMENTS_TABLE"}]},"Period":60,"Stat":"Sum"},"ReturnData":true},
  {"Id":"assignments_write_throttles","MetricStat":{"Metric":{"Namespace":"AWS/DynamoDB","MetricName":"WriteThrottleEvents","Dimensions":[{"Name":"TableName","Value":"$ASSIGNMENTS_TABLE"}]},"Period":60,"Stat":"Sum"},"ReturnData":true},
  {"Id":"assignment_iterator_age","MetricStat":{"Metric":{"Namespace":"AWS/Lambda","MetricName":"IteratorAge","Dimensions":[{"Name":"FunctionName","Value":"$ASSIGNMENT_NOTIFIER_FUNCTION"}]},"Period":60,"Stat":"Maximum"},"ReturnData":true},
  {"Id":"status_iterator_age","MetricStat":{"Metric":{"Namespace":"AWS/Lambda","MetricName":"IteratorAge","Dimensions":[{"Name":"FunctionName","Value":"$STATUS_NOTIFIER_FUNCTION"}]},"Period":60,"Stat":"Maximum"},"ReturnData":true}
]
JSON
)" \
  --output json > "$OUT"

echo "Wrote metric export to $OUT"
