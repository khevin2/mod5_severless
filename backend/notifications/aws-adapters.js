import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { GetCommand, PutCommand, UpdateCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { SendEmailCommand } from '@aws-sdk/client-sesv2';
import { AdminGetUserCommand, ListUsersInGroupCommand } from '@aws-sdk/client-cognito-identity-provider';
import { isEligibleUser } from './notification-service.js';
export class DynamoClaims {
  constructor({ client, tableName, clock = () => new Date() }) { Object.assign(this, { client, tableName, clock }); }
  #times() { const now = Math.floor(this.clock().getTime() / 1000); return { now, leaseUntil: now + 300, expiresAt: now + 604800 }; }
  async claim(idempotencyKey) {
    const { now, leaseUntil, expiresAt } = this.#times();
    try { await this.client.send(new PutCommand({ TableName: this.tableName, Item: { idempotencyKey, state: 'PROCESSING', leaseUntil, expiresAt }, ConditionExpression: 'attribute_not_exists(idempotencyKey)' })); return true; } catch (error) { if (!(error instanceof ConditionalCheckFailedException || error.name === 'ConditionalCheckFailedException')) throw error; }
    const existing = (await this.client.send(new GetCommand({ TableName: this.tableName, Key: { idempotencyKey }, ConsistentRead: true }))).Item; if (!existing || existing.state === 'COMPLETED' || existing.leaseUntil >= now) return false;
    try { await this.client.send(new UpdateCommand({ TableName: this.tableName, Key: { idempotencyKey }, UpdateExpression: 'SET #state = :processing, leaseUntil = :lease, expiresAt = :expires', ConditionExpression: '#state <> :completed AND leaseUntil < :now', ExpressionAttributeNames: { '#state': 'state' }, ExpressionAttributeValues: { ':processing': 'PROCESSING', ':completed': 'COMPLETED', ':lease': leaseUntil, ':expires': expiresAt, ':now': now } })); return true; } catch (error) { if (error instanceof ConditionalCheckFailedException || error.name === 'ConditionalCheckFailedException') return false; throw error; }
  }
  complete(idempotencyKey) { return this.client.send(new UpdateCommand({ TableName: this.tableName, Key: { idempotencyKey }, UpdateExpression: 'SET #state = :completed REMOVE leaseUntil', ExpressionAttributeNames: { '#state': 'state' }, ExpressionAttributeValues: { ':completed': 'COMPLETED' } })); }
  release(idempotencyKey) { return this.client.send(new UpdateCommand({ TableName: this.tableName, Key: { idempotencyKey }, UpdateExpression: 'SET leaseUntil = :expired', ExpressionAttributeValues: { ':expired': 0 } })); }
}
export class CognitoDirectory {
  constructor({ client, userPoolId }) { Object.assign(this, { client, userPoolId }); }
  async getEligibleUser(sub, groupName) {
    try {
      const user = await this.client.send(new AdminGetUserCommand({ UserPoolId: this.userPoolId, Username: sub })); const candidate = isEligibleUser(user);
      return candidate && await this.#isInGroup(sub, groupName) ? candidate : null;
    } catch (error) { if (error.name === 'UserNotFoundException') return null; throw error; }
  }
  async #isInGroup(sub, groupName) { let nextToken; do { const page = await this.listUsersInGroup({ groupName, nextToken }); if (page.Users?.some((entry) => isEligibleUser(entry)?.sub === sub)) return true; nextToken = page.NextToken; } while (nextToken); return false; }
  listUsersInGroup({ groupName, nextToken }) { return this.client.send(new ListUsersInGroupCommand({ UserPoolId: this.userPoolId, GroupName: groupName, NextToken: nextToken })); }
}
export class AssignmentDirectory {
  constructor({ client, tableName }) { Object.assign(this, { client, tableName }); }
  async listEligibleForTask(taskId, directory) { const users = []; let ExclusiveStartKey; do { const page = await this.client.send(new QueryCommand({ TableName: this.tableName, KeyConditionExpression: 'taskId = :taskId', ExpressionAttributeValues: { ':taskId': taskId }, ExclusiveStartKey })); for (const assignment of page.Items ?? []) { const recipient = await directory.getEligibleUser(assignment.userSub, 'Members'); if (recipient) users.push(recipient); } ExclusiveStartKey = page.LastEvaluatedKey; } while (ExclusiveStartKey); return users; }
}
export class SesMailer {
  constructor({ client, senderEmail }) { Object.assign(this, { client, senderEmail }); }
  async send({ type, recipient, item }) { const subject = type === 'ASSIGNMENT' ? 'You have been assigned a task' : 'A task status changed'; const text = type === 'ASSIGNMENT' ? `You have been assigned task ${item.taskId}.` : `Task ${item.taskId} is now ${item.status}.`; await this.client.send(new SendEmailCommand({ FromEmailAddress: this.senderEmail, Destination: { ToAddresses: [recipient.email] }, Content: { Simple: { Subject: { Data: subject }, Body: { Text: { Data: text } } } } })); }
}
