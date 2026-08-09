# Initial Admin bootstrap

Terraform creates only the `Admins` and `Members` groups. It never creates a user or places a personal identity into `Admins`.

After the User Pool exists, use this controlled operator procedure from an authenticated AWS CLI session in the approved sandbox:

~~~bash
aws cognito-idp admin-get-user \
  --region eu-north-1 \
  --user-pool-id "<user-pool-id>" \
  --username "<confirmed-admin-email>"

aws cognito-idp admin-add-user-to-group \
  --region eu-north-1 \
  --user-pool-id "<user-pool-id>" \
  --username "<confirmed-admin-email>" \
  --group-name Admins
~~~

Before the group command, confirm that the returned user is enabled, confirmed, has `email_verified` set to `true`, and its email uses an approved exact domain. Record only redacted command evidence.

Verify the result without printing token values:

~~~bash
aws cognito-idp admin-list-groups-for-user \
  --region eu-north-1 \
  --user-pool-id "<user-pool-id>" \
  --username "<confirmed-admin-email>"
~~~

The person must first complete normal sign-up and email verification. The Post Confirmation trigger then adds `Members`; the explicit operator action above adds `Admins`. Do not enter passwords, access keys, verification codes, or tokens into Terraform variables, source files, evidence, or shell history.
