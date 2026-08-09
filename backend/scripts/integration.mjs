import { AuthenticationDetails, CognitoUser, CognitoUserPool } from 'amazon-cognito-identity-js';

const required = ['API_BASE_URL', 'COGNITO_USER_POOL_ID', 'COGNITO_CLIENT_ID', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'MEMBER_EMAIL', 'MEMBER_PASSWORD'];
for (const name of required) if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
const baseUrl = process.env.API_BASE_URL.replace(/\/$/, '');
const pool = new CognitoUserPool({ UserPoolId: process.env.COGNITO_USER_POOL_ID, ClientId: process.env.COGNITO_CLIENT_ID });

function authenticate(username, password) {
  return new Promise((resolve, reject) => {
    new CognitoUser({ Username: username, Pool: pool }).authenticateUser(
      new AuthenticationDetails({ Username: username, Password: password }),
      { onSuccess: (session) => resolve(session.getIdToken().getJwtToken()), onFailure: reject, newPasswordRequired: reject },
    );
  });
}

function jwtPayload(token) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
}

async function request(path, { token, method = 'GET', body, origin = 'http://localhost:5173' } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(origin ? { Origin: origin } : {}),
      'X-Request-Id': crypto.randomUUID(),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = response.status === 204 ? undefined : await response.json().catch(() => ({}));
  return { response, payload };
}

function expectStatus(result, expected, label) {
  if (result.response.status !== expected) throw new Error(`${label}: expected ${expected}, received ${result.response.status}: ${JSON.stringify(result.payload)}`);
  console.log(`PASS ${label}`);
  return result.payload;
}

const [adminToken, memberToken] = await Promise.all([
  authenticate(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD),
  authenticate(process.env.MEMBER_EMAIL, process.env.MEMBER_PASSWORD),
]);
const memberSub = jwtPayload(memberToken).sub;

expectStatus(await request('/tasks'), 401, 'missing token rejected');
expectStatus(await request('/tasks', { token: 'invalid.token.value' }), 401, 'invalid token rejected');
expectStatus(await request('/tasks', { method: 'OPTIONS', origin: 'http://localhost:5173' }), 204, 'approved CORS preflight');
expectStatus(await request('/tasks', { method: 'OPTIONS', origin: 'https://evil.example' }), 403, 'unapproved CORS origin rejected');

const marker = new Date().toISOString();
let task = expectStatus(await request('/tasks', { token: adminToken, method: 'POST', body: { title: `Phase 4 integration ${marker}` } }), 201, 'Admin creates task');
const unassigned = expectStatus(await request('/tasks', { token: adminToken, method: 'POST', body: { title: `Unassigned access check ${marker}` } }), 201, 'Admin creates unassigned task');
expectStatus(await request(`/tasks/${unassigned.taskId}`, { token: memberToken }), 403, 'Member cannot read unassigned task');

task = expectStatus(await request(`/tasks/${task.taskId}`, { token: adminToken, method: 'PATCH', body: { title: `${task.title} updated`, expectedVersion: task.version } }), 200, 'Admin updates task metadata');
expectStatus(await request(`/tasks/${task.taskId}/assignments`, { token: adminToken, method: 'POST', body: { userSub: memberSub } }), 201, 'Admin assigns Member');
expectStatus(await request(`/tasks/${task.taskId}/assignments`, { token: adminToken, method: 'POST', body: { userSub: memberSub } }), 409, 'duplicate assignment rejected');
expectStatus(await request(`/tasks/${unassigned.taskId}/assignments`, { token: adminToken, method: 'POST', body: { userSub: '00000000-0000-4000-8000-000000000000' } }), 422, 'nonexistent assignee rejected');

const memberTasks = expectStatus(await request('/tasks', { token: memberToken }), 200, 'Member lists assigned tasks');
if (!memberTasks.items.some(({ taskId }) => taskId === task.taskId) || memberTasks.items.some(({ taskId }) => taskId === unassigned.taskId)) throw new Error('Member task filtering failed.');
console.log('PASS Member list contains only assigned integration task');
expectStatus(await request(`/tasks/${task.taskId}`, { token: memberToken }), 200, 'Member reads assigned task');
expectStatus(await request(`/tasks/${task.taskId}/status`, { token: memberToken, method: 'PATCH', body: { status: 'COMPLETED', expectedVersion: task.version } }), 422, 'invalid status transition rejected');
task = expectStatus(await request(`/tasks/${task.taskId}/status`, { token: memberToken, method: 'PATCH', body: { status: 'IN_PROGRESS', expectedVersion: task.version } }), 200, 'assigned Member updates status');
expectStatus(await request(`/tasks/${task.taskId}/status`, { token: memberToken, method: 'PATCH', body: { status: 'PENDING', expectedVersion: task.version - 1 } }), 409, 'stale task update rejected');
expectStatus(await request(`/tasks/${task.taskId}/close`, { token: memberToken, method: 'POST', body: { expectedVersion: task.version } }), 403, 'Member cannot close task');
expectStatus(await request(`/tasks/${task.taskId}/close`, { token: adminToken, method: 'POST', body: { expectedVersion: task.version } }), 200, 'Admin closes task');

console.log('Phase 4 deployed integration checks passed.');
