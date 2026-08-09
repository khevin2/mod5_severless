import { randomUUID } from 'node:crypto';
import { requireAdmin } from './api/auth.js';
import { fail } from './api/errors.js';
import { date, object, only, page, status, text, uuid, version } from './api/validation.js';

const TRANSITIONS = {
  PENDING: new Set(['IN_PROGRESS']),
  IN_PROGRESS: new Set(['PENDING', 'COMPLETED']),
  COMPLETED: new Set(['IN_PROGRESS']),
};

export class TaskService {
  constructor({ tasks, assignments, members, environment = 'dev', clock = () => new Date(), id = randomUUID }) {
    Object.assign(this, { tasks, assignments, members, environment, clock, id });
  }

  now() { return this.clock().toISOString(); }

  async createTask(actor, input) {
    requireAdmin(actor);
    input = object(input);
    only(input, ['title', 'description', 'dueDate']);
    const now = this.now();
    const task = {
      taskId: this.id(),
      listKey: `ENV#${this.environment}#TASKS`,
      title: text(input.title, 'title', 120, { required: true }),
      description: text(input.description, 'description', 4000),
      dueDate: date(input.dueDate, 'dueDate'),
      status: 'PENDING',
      version: 1,
      createdBy: actor.sub,
      createdAt: now,
      updatedAt: now,
    };
    task.createdAtTaskId = `${now}#${task.taskId}`;
    await this.tasks.create(task);
    return task;
  }

  async updateMetadata(actor, taskId, input) {
    requireAdmin(actor);
    uuid(taskId, 'taskId');
    input = object(input);
    only(input, ['title', 'description', 'dueDate', 'expectedVersion']);
    const expectedVersion = version(input.expectedVersion);
    if (!['title', 'description', 'dueDate'].some((field) => Object.hasOwn(input, field))) {
      fail(400, 'INVALID_REQUEST', 'At least one mutable field is required.');
    }
    const patch = { expectedVersion, updatedAt: this.now() };
    if (Object.hasOwn(input, 'title')) patch.title = text(input.title, 'title', 120, { required: true });
    if (Object.hasOwn(input, 'description')) patch.description = text(input.description, 'description', 4000, { nullable: true });
    if (Object.hasOwn(input, 'dueDate')) patch.dueDate = date(input.dueDate, 'dueDate', { nullable: true });
    return this.tasks.updateMetadata(taskId, patch);
  }

  async assignTask(actor, taskId, input) {
    requireAdmin(actor);
    uuid(taskId, 'taskId');
    input = object(input);
    only(input, ['userSub']);
    const userSub = uuid(input.userSub, 'userSub');
    if (!await this.tasks.get(taskId)) fail(404, 'NOT_FOUND', 'Task was not found.');
    if (!await this.members.isEligibleMember(userSub)) {
      fail(422, 'INELIGIBLE_ASSIGNEE', 'The selected user is not an eligible Member.');
    }
    const assignedAt = this.now();
    const assignment = {
      taskId,
      userSub,
      assignedBy: actor.sub,
      assignedAt,
      assignedAtTaskId: `${assignedAt}#${taskId}`,
    };
    await this.assignments.create(assignment);
    return assignment;
  }

  async listMembers(actor, query) {
    requireAdmin(actor);
    return this.members.list(page(query));
  }

  async listAssignments(actor, taskId, query) {
    requireAdmin(actor);
    uuid(taskId, 'taskId');
    if (!await this.tasks.get(taskId)) fail(404, 'NOT_FOUND', 'Task was not found.');
    return this.assignments.listForTask(taskId, page(query));
  }

  async getTask(actor, taskId) {
    uuid(taskId, 'taskId');
    if (!actor.isAdmin && !await this.assignments.has(taskId, actor.sub)) {
      fail(403, 'FORBIDDEN', 'Task access is not permitted.');
    }
    const task = await this.tasks.get(taskId);
    if (!task) fail(404, 'NOT_FOUND', 'Task was not found.');
    return task;
  }

  async listTasks(actor, query) {
    const pagination = page(query);
    if (actor.isAdmin) return this.tasks.list(pagination);
    const assignmentPage = await this.assignments.listForMember(actor.sub, pagination);
    const items = await this.tasks.getMany(assignmentPage.items.map((item) => item.taskId));
    const byId = new Map(items.map((item) => [item.taskId, item]));
    return {
      items: assignmentPage.items.map((item) => byId.get(item.taskId)).filter(Boolean),
      nextCursor: assignmentPage.nextCursor,
    };
  }

  async updateStatus(actor, taskId, input) {
    uuid(taskId, 'taskId');
    input = object(input);
    only(input, ['status', 'expectedVersion']);
    const nextStatus = status(input.status);
    const expectedVersion = version(input.expectedVersion);
    if (!actor.isAdmin && !await this.assignments.has(taskId, actor.sub)) {
      fail(403, 'FORBIDDEN', 'Task access is not permitted.');
    }
    const current = await this.tasks.get(taskId);
    if (!current) fail(404, 'NOT_FOUND', 'Task was not found.');
    if (current.version !== expectedVersion) fail(409, 'STALE_VERSION', 'The task was updated by another request.');
    if (current.status === nextStatus) return current;
    if (current.status === 'CLOSED' || !TRANSITIONS[current.status]?.has(nextStatus)) {
      fail(422, 'INVALID_STATUS_TRANSITION', 'The requested status transition is not allowed.');
    }
    return this.tasks.updateStatus(taskId, { status: nextStatus, expectedVersion, updatedAt: this.now() });
  }

  async closeTask(actor, taskId, input) {
    requireAdmin(actor);
    uuid(taskId, 'taskId');
    input = object(input);
    only(input, ['expectedVersion']);
    const expectedVersion = version(input.expectedVersion);
    const current = await this.tasks.get(taskId);
    if (!current) fail(404, 'NOT_FOUND', 'Task was not found.');
    if (current.version !== expectedVersion) fail(409, 'STALE_VERSION', 'The task was updated by another request.');
    if (current.status === 'CLOSED') return current;
    const now = this.now();
    return this.tasks.close(taskId, { expectedVersion, updatedAt: now, closedAt: now });
  }
}
