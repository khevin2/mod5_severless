import { randomUUID } from 'node:crypto';
import { actorFromClaims } from './api/auth.js';
import { ApiError, fail } from './api/errors.js';

const REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;
const taskView = ({ taskId, title, description, status, dueDate, version, createdBy, createdAt, updatedAt, closedAt }) => ({ taskId, title, ...(description !== undefined ? { description } : {}), status, ...(dueDate !== undefined ? { dueDate } : {}), version, createdBy, createdAt, updatedAt, ...(closedAt !== undefined ? { closedAt } : {}) });
const assignmentView = ({ taskId, userSub, assignedBy, assignedAt }) => ({ taskId, userSub, assignedBy, assignedAt });

function header(event, name) {
  const entry = Object.entries(event.headers ?? {}).find(([key]) => key.toLowerCase() === name.toLowerCase());
  return entry?.[1];
}

function requestId(event) {
  const supplied = header(event, 'x-request-id');
  return REQUEST_ID.test(supplied ?? '') ? supplied : event.requestContext?.requestId ?? randomUUID();
}

function parseBody(event) {
  if (!event.body) fail(400, 'INVALID_REQUEST', 'A JSON request body is required.');
  try {
    const body = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
    return JSON.parse(body);
  } catch {
    fail(400, 'INVALID_JSON', 'Request body must contain valid JSON.');
  }
}

export function createTaskApiHandler({ service, expectedClientId, allowedOrigins = [] }) {
  return async function handler(event) {
    const correlationId = requestId(event);
    const origin = header(event, 'origin');
    const cors = origin && allowedOrigins.includes(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
    const respond = (statusCode, body, extraHeaders = {}) => ({
      statusCode,
      headers: { 'Content-Type': 'application/json', 'X-Request-Id': correlationId, ...cors, ...extraHeaders },
      body: statusCode === 204 ? '' : JSON.stringify(body),
    });

    try {
      if (event.httpMethod === 'OPTIONS') {
        if (!origin || !allowedOrigins.includes(origin)) fail(403, 'CORS_ORIGIN_DENIED', 'Origin is not allowed.');
        return respond(204, undefined, {
          'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization,Content-Type,X-Request-Id',
          'Access-Control-Max-Age': '600',
        });
      }

      const actor = actorFromClaims(event.requestContext?.authorizer?.claims, expectedClientId);
      const resource = event.resource ?? event.path;
      const route = `${event.httpMethod} ${resource}`;
      const taskId = event.pathParameters?.taskId;
      let result;

      switch (route) {
        case 'GET /v1/members':
          result = await service.listMembers(actor, event.queryStringParameters ?? {});
          return respond(200, result);
        case 'GET /v1/tasks':
          result = await service.listTasks(actor, event.queryStringParameters ?? {});
          return respond(200, { ...result, items: result.items.map(taskView) });
        case 'POST /v1/tasks':
          result = await service.createTask(actor, parseBody(event));
          return respond(201, taskView(result), { Location: `/v1/tasks/${result.taskId}` });
        case 'GET /v1/tasks/{taskId}':
          return respond(200, taskView(await service.getTask(actor, taskId)));
        case 'PATCH /v1/tasks/{taskId}':
          return respond(200, taskView(await service.updateMetadata(actor, taskId, parseBody(event))));
        case 'GET /v1/tasks/{taskId}/assignments':
          result = await service.listAssignments(actor, taskId, event.queryStringParameters ?? {});
          return respond(200, { ...result, items: result.items.map(assignmentView) });
        case 'POST /v1/tasks/{taskId}/assignments':
          return respond(201, assignmentView(await service.assignTask(actor, taskId, parseBody(event))));
        case 'PATCH /v1/tasks/{taskId}/status':
          return respond(200, taskView(await service.updateStatus(actor, taskId, parseBody(event))));
        case 'POST /v1/tasks/{taskId}/close':
          return respond(200, taskView(await service.closeTask(actor, taskId, parseBody(event))));
        default:
          fail(404, 'NOT_FOUND', 'Route was not found.');
      }
    } catch (error) {
      if (error instanceof ApiError) {
        return respond(error.statusCode, { error: { code: error.code, message: error.message, requestId: correlationId, ...(error.details ? { details: error.details } : {}) } });
      }
      console.error(JSON.stringify({ severity: 'ERROR', service: 'task-api', requestId: correlationId, operation: `${event.httpMethod} ${event.resource ?? event.path}`, errorName: error?.name ?? 'Error' }));
      return respond(500, { error: { code: 'INTERNAL_ERROR', message: 'The request could not be completed.', requestId: correlationId } });
    }
  };
}
