import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'; import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'; import { SESv2Client } from '@aws-sdk/client-sesv2';
import { AssignmentDirectory, CognitoDirectory, DynamoClaims, SesMailer } from '../notifications/aws-adapters.js'; import { NotificationService, processRecords } from '../notifications/notification-service.js';
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const service = new NotificationService({ directory: new CognitoDirectory({ client: new CognitoIdentityProviderClient({}), userPoolId: process.env.USER_POOL_ID }), assignments: new AssignmentDirectory({ client: ddb, tableName: process.env.ASSIGNMENTS_TABLE }), claims: new DynamoClaims({ client: ddb, tableName: process.env.IDEMPOTENCY_TABLE }), mailer: new SesMailer({ client: new SESv2Client({}), senderEmail: process.env.SES_SENDER_EMAIL }) });
export const handler = (event) => processRecords(event.Records ?? [], (record) => service.sendStatusChange(record));
