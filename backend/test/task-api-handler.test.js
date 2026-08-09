import test from 'node:test';
import assert from 'node:assert/strict';
import { createTaskApiHandler } from '../src/task-api-handler.js';

const task = { taskId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', title: 'Task', status: 'PENDING', version: 1, createdBy: '11111111-1111-4111-8111-111111111111', createdAt: '2026-08-06T10:00:00.000Z', updatedAt: '2026-08-06T10:00:00.000Z' };
const claims = { sub: task.createdBy, token_use: 'id', aud: 'client-id', 'cognito:groups': 'Admins' };
const event = (overrides = {}) => ({ httpMethod: 'GET', resource: '/v1/tasks', headers: {}, requestContext: { requestId: 'request-1', authorizer: { claims } }, ...overrides });

function setup() {
  const calls = [];
  const service = {
    async listTasks(actor) { calls.push(['listTasks', actor]); return { items: [task] }; },
    async createTask(actor, body) { calls.push(['createTask', actor, body]); return task; },
  };
  return { calls, handler: createTaskApiHandler({ service, expectedClientId: 'client-id', allowedOrigins: ['http://localhost:5173'] }) };
}

test('handler derives Admin identity from verified claims and creates a task', async () => {
  const { handler, calls } = setup();
  const response = await handler(event({ httpMethod: 'POST', resource: '/v1/tasks', body: JSON.stringify({ title: 'Task' }), headers: { origin: 'http://localhost:5173' } }));
  assert.equal(response.statusCode, 201);
  assert.equal(response.headers['Access-Control-Allow-Origin'], 'http://localhost:5173');
  assert.equal(response.headers.Location, `/v1/tasks/${task.taskId}`);
  assert.equal(calls[0][1].sub, claims.sub);
  assert.equal(calls[0][1].isAdmin, true);
});

test('handler rejects missing or wrong-audience claims before business logic', async () => {
  const { handler, calls } = setup();
  const response = await handler(event({ requestContext: { requestId: 'request-2', authorizer: {} } }));
  assert.equal(response.statusCode, 401);
  assert.equal(JSON.parse(response.body).error.code, 'UNAUTHORIZED');
  assert.equal(calls.length, 0);
});

test('CORS preflight permits only configured origins', async () => {
  const { handler } = setup();
  const allowed = await handler(event({ httpMethod: 'OPTIONS', headers: { Origin: 'http://localhost:5173' }, requestContext: { requestId: 'request-3' } }));
  assert.equal(allowed.statusCode, 204);
  assert.equal(allowed.headers['Access-Control-Allow-Origin'], 'http://localhost:5173');
  const denied = await handler(event({ httpMethod: 'OPTIONS', headers: { Origin: 'https://evil.example' }, requestContext: { requestId: 'request-4' } }));
  assert.equal(denied.statusCode, 403);
  assert.equal(denied.headers['Access-Control-Allow-Origin'], undefined);
});
