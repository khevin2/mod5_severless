resource "aws_amplify_app" "this" {
  name                        = var.name
  platform                    = "WEB"
  enable_branch_auto_deletion = true
  repository                  = var.repository_url
  access_token                = var.access_token
  build_spec                  = var.build_spec

  custom_rule {
    source = "</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>"
    target = "/index.html"
    status = "200"
  }

  tags = var.tags
}
