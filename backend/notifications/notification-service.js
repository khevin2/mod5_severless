const APPROVED_DOMAINS = new Set(['amalitech.com', 'amalitechtraining.org']);
const value = (attribute) => attribute?.S;
export function image(record, key) { return Object.fromEntries(Object.entries(record?.dynamodb?.[key] ?? {}).map(([name, attribute]) => [name, value(attribute)])); }
export function isStatusChange(record) { if (record.eventName !== 'MODIFY') return false; const oldStatus = image(record, 'OldImage').status; const newStatus = image(record, 'NewImage').status; return Boolean(oldStatus && newStatus && oldStatus !== newStatus); }
export function isEligibleUser(user) {
  const attributes = Object.fromEntries((user.Attributes ?? user.UserAttributes ?? []).map(({ Name, Value }) => [Name, Value])); const email = attributes.email?.trim().toLowerCase(); const domain = email?.split('@')[1];
  return user.Enabled === true && user.UserStatus === 'CONFIRMED' && attributes.email_verified === 'true' && APPROVED_DOMAINS.has(domain) ? { sub: attributes.sub, email } : null;
}
export async function listEligibleGroupUsers(directory, groupName) {
  const users = new Map(); let nextToken;
  do { const page = await directory.listUsersInGroup({ groupName, nextToken }); for (const user of page.Users ?? []) { const recipient = isEligibleUser(user); if (recipient?.sub) users.set(recipient.sub, recipient); } nextToken = page.NextToken; } while (nextToken);
  return [...users.values()];
}
export class NotificationService {
  constructor({ directory, assignments, claims, mailer }) { Object.assign(this, { directory, assignments, claims, mailer }); }
  async sendAssignment(record) {
    if (record.eventName !== 'INSERT') return; const assignment = image(record, 'NewImage'); if (!assignment.taskId || !assignment.userSub) return;
    const recipient = await this.directory.getEligibleUser(assignment.userSub, 'Members'); if (recipient) await this.#send('ASSIGNMENT', record.eventID, recipient, assignment);
  }
  async sendStatusChange(record) {
    if (!isStatusChange(record)) return; const task = image(record, 'NewImage');
    const [admins, assigned] = await Promise.all([listEligibleGroupUsers(this.directory, 'Admins'), this.assignments.listEligibleForTask(task.taskId, this.directory)]);
    const recipients = new Map([...admins, ...assigned].map((recipient) => [recipient.sub, recipient])); await Promise.all([...recipients.values()].map((recipient) => this.#send('STATUS', record.eventID, recipient, task)));
  }
  async #send(type, eventId, recipient, item) {
    const key = `${type}#${eventId}#${recipient.sub}`; if (!await this.claims.claim(key)) return;
    try { await this.mailer.send({ type, recipient, item }); await this.claims.complete(key); } catch (error) { await this.claims.release(key); throw error; }
  }
}
export async function processRecords(records, process) {
  const failures = []; for (const record of records) { try { await process(record); } catch (error) { const itemIdentifier = record.dynamodb?.SequenceNumber; console.error(JSON.stringify({ severity: 'ERROR', operation: 'notification', eventId: record.eventID, errorName: error.name })); if (!itemIdentifier) throw new Error('Failed DynamoDB stream record is missing SequenceNumber.', { cause: error }); failures.push({ itemIdentifier }); } }
  return { batchItemFailures: failures };
}
