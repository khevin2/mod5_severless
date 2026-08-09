import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { TaskService } from '../src/task-service.js';
import { createTaskApiHandler } from '../src/task-api-handler.js';
import { CognitoMembers, DynamoAssignments, DynamoTasks } from './aws-adapters.js';

const required = ['TASKS_TABLE', 'ASSIGNMENTS_TABLE', 'TASKS_CREATED_AT_INDEX', 'MEMBER_TASKS_INDEX', 'USER_POOL_ID', 'COGNITO_CLIENT_ID', 'ENVIRONMENT'];
for (const name of required) {
  if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
}

const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});
const cognitoClient = new CognitoIdentityProviderClient({});
const service = new TaskService({
  tasks: new DynamoTasks({
    client: documentClient,
    tableName: process.env.TASKS_TABLE,
    createdAtIndex: process.env.TASKS_CREATED_AT_INDEX,
    environment: process.env.ENVIRONMENT,
  }),
  assignments: new DynamoAssignments({
    client: documentClient,
    tableName: process.env.ASSIGNMENTS_TABLE,
    memberTasksIndex: process.env.MEMBER_TASKS_INDEX,
  }),
  members: new CognitoMembers({ client: cognitoClient, userPoolId: process.env.USER_POOL_ID }),
  environment: process.env.ENVIRONMENT,
});

export const handler = createTaskApiHandler({
  service,
  expectedClientId: process.env.COGNITO_CLIENT_ID,
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean),
});
