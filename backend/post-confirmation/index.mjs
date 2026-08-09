import {
  AdminAddUserToGroupCommand,
  CognitoIdentityProviderClient,
} from "@aws-sdk/client-cognito-identity-provider";

const client = new CognitoIdentityProviderClient({});

export async function handler(event) {
  if (event?.triggerSource !== "PostConfirmation_ConfirmSignUp") return event;
  await client.send(new AdminAddUserToGroupCommand({
    GroupName: "Members",
    UserPoolId: event.userPoolId,
    Username: event.userName,
  }));
  return event;
}
