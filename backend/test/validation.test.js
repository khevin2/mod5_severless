import assert from 'node:assert/strict';
import test from 'node:test';
import { uuid } from '../src/api/validation.js';

test('UUID validation accepts a Cognito-compatible UUIDv7 subject', () => {
  assert.equal(uuid('102c093c-b051-70f5-67f1-f15bdc94e10c', 'userSub'), '102c093c-b051-70f5-67f1-f15bdc94e10c');
});