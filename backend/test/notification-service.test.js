import test from 'node:test';
import assert from 'node:assert/strict';
import { NotificationService, processRecords } from '../notifications/notification-service.js';

const user = (sub, email) => ({ sub, email });
const assignmentRecord = (eventID = 'assignment-1') => ({ eventID, eventName: 'INSERT', dynamodb: { SequenceNumber: `${eventID}-sequence`, NewImage: { taskId: { S: 'task-1' }, userSub: { S: 'member-1' } } } });
const statusRecord = (eventID = 'status-1') => ({ eventID, eventName: 'MODIFY', dynamodb: { SequenceNumber: `${eventID}-sequence`, OldImage: { taskId: { S: 'task-1' }, status: { S: 'PENDING' } }, NewImage: { taskId: { S: 'task-1' }, status: { S: 'IN_PROGRESS' } } } });

function setup({ reject = false } = {}) {
  const sent = []; const completed = []; const claimed = new Set();
  const service = new NotificationService({
    directory: { getEligibleUser: async () => user('member-1', 'member@amalitechtraining.org'), listUsersInGroup: async () => ({ Users: [] }) },
    assignments: { listEligibleForTask: async () => [user('member-1', 'member@amalitechtraining.org')] },
    claims: { claim: async (key) => !claimed.has(key) && (claimed.add(key), true), complete: async (key) => completed.push(key), release: async () => {} },
    mailer: { send: async (message) => { if (reject) throw new Error('SES unavailable'); sent.push(message); } },
  });
  return { service, sent, completed };
}

test('sends one assignment email and skips duplicate stream delivery', async () => {
  const { service, sent, completed } = setup(); const record = assignmentRecord();
  await service.sendAssignment(record); await service.sendAssignment(record);
  assert.equal(sent.length, 1); assert.deepEqual(completed, ['ASSIGNMENT#assignment-1#member-1']);
});

test('sends status notifications only for a real status change', async () => {
  const { service, sent } = setup(); await service.sendStatusChange(statusRecord());
  await service.sendStatusChange({ ...statusRecord('status-2'), dynamodb: { OldImage: { taskId: { S: 'task-1' }, status: { S: 'PENDING' } }, NewImage: { taskId: { S: 'task-1' }, status: { S: 'PENDING' } } } });
  assert.equal(sent.length, 1); assert.equal(sent[0].type, 'STATUS');
});

test('returns only failed records for retry', async () => {
  const { service } = setup({ reject: true }); const result = await processRecords([assignmentRecord('ok'), assignmentRecord('retry')], (record) => record.eventID === 'retry' ? service.sendAssignment(record) : undefined);
  assert.deepEqual(result, { batchItemFailures: [{ itemIdentifier: 'retry-sequence' }] });
});

test('rejects the whole batch when a failed stream record has no sequence number', async () => {
  const record = assignmentRecord('missing-sequence'); delete record.dynamodb.SequenceNumber;
  await assert.rejects(processRecords([record], async () => { throw new Error('SES unavailable'); }), /missing SequenceNumber/);
});
