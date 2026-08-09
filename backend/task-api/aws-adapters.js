import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import {
  BatchGetCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  AdminGetUserCommand,
  AdminListGroupsForUserCommand,
  ListUsersInGroupCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { fail } from '../src/api/errors.js';

const APPROVED_DOMAINS = new Set(['amalitech.com', 'amalitechtraining.org']);
const conditional = (error) => error instanceof ConditionalCheckFailedException || error?.name === 'ConditionalCheckFailedException';

export class CursorCodec {
  encode(context, key) {
    if (!key) return undefined;
    return Buffer.from(JSON.stringify({ version: 1, context, key }), 'utf8').toString('base64url');
  }

  decode(cursor, context) {
    if (!cursor) return undefined;
    try {
      const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
      if (value.version !== 1 || value.context !== context || !value.key || typeof value.key !== 'object') throw new Error('mismatch');
      return value.key;
    } catch {
      fail(400, 'INVALID_CURSOR', 'cursor is invalid for this request.');
    }
  }
}

export class DynamoTasks {
  constructor({ client, tableName, createdAtIndex, environment, cursors = new CursorCodec() }) {
    Object.assign(this, { client, tableName, createdAtIndex, environment, cursors });
  }

  async create(task) {
    try {
      await this.client.send(new PutCommand({
        TableName: this.tableName,
        Item: task,
        ConditionExpression: 'attribute_not_exists(taskId)',
      }));
    } catch (error) {
      if (conditional(error)) fail(409, 'CONFLICT', 'Task already exists.');
      throw error;
    }
  }

  async get(taskId) {
    return (await this.client.send(new GetCommand({ TableName: this.tableName, Key: { taskId }, ConsistentRead: true }))).Item;
  }

  async getMany(taskIds) {
    if (!taskIds.length) return [];
    const response = await this.client.send(new BatchGetCommand({
      RequestItems: { [this.tableName]: { Keys: taskIds.map((taskId) => ({ taskId })) } },
    }));
    return response.Responses?.[this.tableName] ?? [];
  }

  async list({ limit, cursor }) {
    const context = 'tasks:admin';
    const response = await this.client.send(new QueryCommand({
      TableName: this.tableName,
      IndexName: this.createdAtIndex,
      KeyConditionExpression: 'listKey = :listKey',
      ExpressionAttributeValues: { ':listKey': `ENV#${this.environment}#TASKS` },
      ScanIndexForward: false,
      Limit: limit,
      ExclusiveStartKey: this.cursors.decode(cursor, context),
    }));
    return { items: response.Items ?? [], nextCursor: this.cursors.encode(context, response.LastEvaluatedKey) };
  }

  async updateMetadata(taskId, patch) {
    const names = { '#version': 'version', '#updatedAt': 'updatedAt' };
    const values = { ':expected': patch.expectedVersion, ':one': 1, ':updatedAt': patch.updatedAt };
    const sets = ['#updatedAt = :updatedAt', '#version = #version + :one'];
    const removes = [];
    for (const field of ['title', 'description', 'dueDate']) {
      if (!Object.hasOwn(patch, field)) continue;
      names[`#${field}`] = field;
      if (patch[field] === null) removes.push(`#${field}`);
      else { values[`:${field}`] = patch[field]; sets.push(`#${field} = :${field}`); }
    }
    return this.#update(taskId, patch.expectedVersion, names, values, sets, removes);
  }

  updateStatus(taskId, patch) {
    return this.#update(
      taskId,
      patch.expectedVersion,
      { '#status': 'status', '#version': 'version', '#updatedAt': 'updatedAt' },
      { ':status': patch.status, ':expected': patch.expectedVersion, ':one': 1, ':updatedAt': patch.updatedAt },
      ['#status = :status', '#updatedAt = :updatedAt', '#version = #version + :one'],
      [],
    );
  }

  close(taskId, patch) {
    return this.#update(
      taskId,
      patch.expectedVersion,
      { '#status': 'status', '#version': 'version', '#updatedAt': 'updatedAt', '#closedAt': 'closedAt' },
      { ':status': 'CLOSED', ':expected': patch.expectedVersion, ':one': 1, ':updatedAt': patch.updatedAt, ':closedAt': patch.closedAt },
      ['#status = :status', '#updatedAt = :updatedAt', '#closedAt = :closedAt', '#version = #version + :one'],
      [],
    );
  }

  async #update(taskId, expectedVersion, names, values, sets, removes) {
    try {
      const response = await this.client.send(new UpdateCommand({
        TableName: this.tableName,
        Key: { taskId },
        UpdateExpression: `SET ${sets.join(', ')}${removes.length ? ` REMOVE ${removes.join(', ')}` : ''}`,
        ConditionExpression: '#version = :expected',
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ReturnValues: 'ALL_NEW',
      }));
      return response.Attributes;
    } catch (error) {
      if (!conditional(error)) throw error;
      if (!await this.get(taskId)) fail(404, 'NOT_FOUND', 'Task was not found.');
      fail(409, 'STALE_VERSION', 'The task was updated by another request.', { expectedVersion });
    }
  }
}

export class DynamoAssignments {
  constructor({ client, tableName, memberTasksIndex, cursors = new CursorCodec() }) {
    Object.assign(this, { client, tableName, memberTasksIndex, cursors });
  }

  async create(assignment) {
    try {
      await this.client.send(new PutCommand({
        TableName: this.tableName,
        Item: assignment,
        ConditionExpression: 'attribute_not_exists(taskId) AND attribute_not_exists(userSub)',
      }));
    } catch (error) {
      if (conditional(error)) fail(409, 'DUPLICATE_ASSIGNMENT', 'The Member is already assigned to this task.');
      throw error;
    }
  }

  async has(taskId, userSub) {
    return Boolean((await this.client.send(new GetCommand({
      TableName: this.tableName,
      Key: { taskId, userSub },
      ConsistentRead: true,
    }))).Item);
  }

  async listForMember(userSub, { limit, cursor }) {
    const context = `tasks:member:${userSub}`;
    const response = await this.client.send(new QueryCommand({
      TableName: this.tableName,
      IndexName: this.memberTasksIndex,
      KeyConditionExpression: 'userSub = :userSub',
      ExpressionAttributeValues: { ':userSub': userSub },
      ScanIndexForward: false,
      Limit: limit,
      ExclusiveStartKey: this.cursors.decode(cursor, context),
    }));
    return { items: response.Items ?? [], nextCursor: this.cursors.encode(context, response.LastEvaluatedKey) };
  }

  async listForTask(taskId, { limit, cursor }) {
    const context = `assignments:${taskId}`;
    const response = await this.client.send(new QueryCommand({
      TableName: this.tableName,
      KeyConditionExpression: 'taskId = :taskId',
      ExpressionAttributeValues: { ':taskId': taskId },
      Limit: limit,
      ExclusiveStartKey: this.cursors.decode(cursor, context),
    }));
    return { items: response.Items ?? [], nextCursor: this.cursors.encode(context, response.LastEvaluatedKey) };
  }
}

function eligibleUser(user) {
  const attributes = Object.fromEntries((user?.UserAttributes ?? user?.Attributes ?? []).map(({ Name, Value }) => [Name, Value]));
  const email = attributes.email?.trim().toLowerCase();
  const pieces = email?.split('@') ?? [];
  if (user?.Enabled !== true || user?.UserStatus !== 'CONFIRMED' || attributes.email_verified !== 'true' || pieces.length !== 2 || !APPROVED_DOMAINS.has(pieces[1])) return null;
  return { userSub: attributes.sub ?? user.Username, email };
}

export class CognitoMembers {
  constructor({ client, userPoolId, cursors = new CursorCodec() }) {
    Object.assign(this, { client, userPoolId, cursors });
  }

  async isEligibleMember(userSub) {
    try {
      const [user, groups] = await Promise.all([
        this.client.send(new AdminGetUserCommand({ UserPoolId: this.userPoolId, Username: userSub })),
        this.client.send(new AdminListGroupsForUserCommand({ UserPoolId: this.userPoolId, Username: userSub })),
      ]);
      return Boolean(eligibleUser(user) && groups.Groups?.some(({ GroupName }) => GroupName === 'Members'));
    } catch (error) {
      if (error?.name === 'UserNotFoundException') return false;
      throw error;
    }
  }

  async list({ limit, cursor }) {
    const context = 'members';
    const response = await this.client.send(new ListUsersInGroupCommand({
      UserPoolId: this.userPoolId,
      GroupName: 'Members',
      Limit: Math.min(limit, 60),
      NextToken: this.cursors.decode(cursor, context)?.nextToken,
    }));
    return {
      items: (response.Users ?? []).map(eligibleUser).filter(Boolean),
      nextCursor: this.cursors.encode(context, response.NextToken ? { nextToken: response.NextToken } : undefined),
    };
  }
}
