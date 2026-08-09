import { fail } from './errors.js';

const GROUPS = new Set(['Admins', 'Members']);

export function actorFromClaims(claims, expectedClientId) {
  if (!claims?.sub || typeof claims.sub !== 'string' || claims.token_use !== 'id' || (expectedClientId && claims.aud !== expectedClientId)) {
    fail(401, 'UNAUTHORIZED', 'A valid authenticated user is required.');
  }
  const rawGroups = Array.isArray(claims['cognito:groups'])
    ? claims['cognito:groups']
    : String(claims['cognito:groups'] ?? '').replace(/^\[|\]$/g, '').split(',');
  const groups = rawGroups.map((group) => group.trim()).filter((group) => GROUPS.has(group));
  if (!groups.length) fail(403, 'FORBIDDEN', 'The user has no application role.');
  return { sub: claims.sub, isAdmin: groups.includes('Admins'), isMember: groups.includes('Members') };
}

export function requireAdmin(actor) {
  if (!actor.isAdmin) fail(403, 'FORBIDDEN', 'Administrator access is required.');
}
