import { fail } from './errors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[0-9a-f][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = new Set(['PENDING', 'IN_PROGRESS', 'COMPLETED']);

export function object(value) { if (!value || Array.isArray(value) || typeof value !== 'object') fail(400, 'INVALID_REQUEST', 'Request body must be a JSON object.'); return value; }
export function only(value, allowed) { const unexpected = Object.keys(value).filter((key) => !allowed.includes(key)); if (unexpected.length) fail(400, 'INVALID_REQUEST', 'Request contains unsupported fields.', { fields: unexpected }); }
export function text(value, field, maximum, { nullable = false, required = false } = {}) {
  if (value === undefined && required) fail(400, 'INVALID_REQUEST', `${field} is required.`);
  if (value === undefined) return undefined;
  if (value === null && nullable) return null;
  if (typeof value !== 'string' || !value.trim() || value.length > maximum) fail(422, 'VALIDATION_FAILED', `${field} is invalid.`);
  return value.trim();
}
export function date(value, field, { nullable = false } = {}) {
  if (value === undefined) return undefined;
  if (value === null && nullable) return null;
  if (typeof value !== 'string' || !DATE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) fail(422, 'VALIDATION_FAILED', `${field} must be an ISO date.`);
  return value;
}
export function version(value) { if (!Number.isInteger(value) || value < 1) fail(422, 'VALIDATION_FAILED', 'expectedVersion must be a positive integer.'); return value; }
export function uuid(value, field) { if (typeof value !== 'string' || !UUID.test(value)) fail(422, 'VALIDATION_FAILED', `${field} must be a UUID.`); return value; }
export function status(value) { if (!STATUSES.has(value)) fail(422, 'VALIDATION_FAILED', 'status must be PENDING, IN_PROGRESS, or COMPLETED.'); return value; }
export function page(query = {}) {
  const limit = Number(query.limit ?? 25);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) fail(400, 'INVALID_PAGINATION', 'limit must be an integer from 1 to 100.');
  if (query.cursor !== undefined && (typeof query.cursor !== 'string' || !query.cursor || query.cursor.length > 2048)) fail(400, 'INVALID_CURSOR', 'cursor is invalid.');
  return { limit, cursor: query.cursor };
}