output "authorizer_id" {
  value = aws_api_gateway_authorizer.cognito.id
}

output "rest_api_id" {
  value = aws_api_gateway_rest_api.this.id
}

output "api_name" {
  value = aws_api_gateway_rest_api.this.name
}

output "base_url" {
  value = "${aws_api_gateway_stage.this.invoke_url}/v1"
}
