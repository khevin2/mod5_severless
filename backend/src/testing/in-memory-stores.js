import { fail } from '../api/errors.js';

export class InMemoryTasks {
  constructor(items = []) { this.items = new Map(items.map((item) => [item.taskId, structuredClone(item)])); }
  async create(task) { if (this.items.has(task.taskId)) fail(409, 'CONFLICT', 'Task already exists.'); this.items.set(task.taskId, structuredClone(task)); }
  async get(id) { const item = this.items.get(id); return item && structuredClone(item); }
  async getMany(ids) { return Promise.all(ids.map((id) => this.get(id))).then((items) => items.filter(Boolean)); }
  async list({ limit }) { return { items: [...this.items.values()].sort((a, b) => b.createdAtTaskId.localeCompare(a.createdAtTaskId)).slice(0, limit).map((item) => structuredClone(item)) }; }
  async updateMetadata(id, patch) { return this.#update(id, patch); }
  async updateStatus(id, patch) { return this.#update(id, patch); }
  async close(id, patch) { return this.#update(id, { ...patch, status: 'CLOSED' }); }
  async #update(id, patch) {
    const item = this.items.get(id);
    if (!item) fail(404, 'NOT_FOUND', 'Task was not found.');
    if (item.version !== patch.expectedVersion) fail(409, 'STALE_VERSION', 'The task was updated by another request.');
    const next = { ...item, ...patch, version: item.version + 1 };
    delete next.expectedVersion;
    this.items.set(id, next);
    return structuredClone(next);
  }
}

export class InMemoryAssignments {
  constructor(items = []) { this.items = new Map(items.map((item) => [`${item.taskId}:${item.userSub}`, structuredClone(item)])); }
  async create(item) { const key = `${item.taskId}:${item.userSub}`; if (this.items.has(key)) fail(409, 'DUPLICATE_ASSIGNMENT', 'The Member is already assigned to this task.'); this.items.set(key, structuredClone(item)); }
  async has(taskId, userSub) { return this.items.has(`${taskId}:${userSub}`); }
  async listForMember(userSub, { limit }) { return { items: [...this.items.values()].filter((item) => item.userSub === userSub).sort((a, b) => b.assignedAtTaskId.localeCompare(a.assignedAtTaskId)).slice(0, limit).map((item) => structuredClone(item)) }; }
  async listForTask(taskId, { limit }) { return { items: [...this.items.values()].filter((item) => item.taskId === taskId).slice(0, limit).map((item) => structuredClone(item)) }; }
}

export class InMemoryMembers {
  constructor(eligible = []) { this.eligible = new Set(eligible); }
  async isEligibleMember(userSub) { return this.eligible.has(userSub); }
  async list({ limit }) { return { items: [...this.eligible].slice(0, limit).map((userSub) => ({ userSub, email: `${userSub}@amalitechtraining.org` })) }; }
}
