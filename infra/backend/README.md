# Terraform backend bootstrap

This independent Terraform root creates the S3 state bucket and DynamoDB lock table for the parent `infra/` root. It deliberately uses Terraform's default local backend: a backend cannot store its own state before that backend exists.

Run these commands before initializing `../`:

```bash
terraform init
terraform apply
terraform output -raw main_backend_hcl > ../backend.hcl
```

Then initialize the main infrastructure root:

```bash
cd ..
terraform init -backend-config=backend.hcl
```

`backend.hcl` is ignored and contains no credentials. Review the bootstrap plan before applying it. The S3 bucket uses versioning, default encryption, public-access blocking, bucket-owner enforced ownership, and noncurrent-version expiry. The DynamoDB table uses the required String `LockID` primary key and on-demand billing.

Do not destroy this bootstrap root until the main state has been migrated or is no longer required.
