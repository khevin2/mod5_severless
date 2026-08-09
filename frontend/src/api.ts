import { idToken } from './auth';
import type { AppConfig } from './config';

export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CLOSED';
export type Task = {
  taskId: string;
  title: string;
  description?: string;
  dueDate?: string;
  status: TaskStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type Member = { userSub: string; email: string };
type Page<T> = { items: T[]; nextCursor?: string };
type TaskMetadataUpdate = { title: string; description: string | null; dueDate: string | null };

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
  ) {
    super(message);
  }
}

export class Api {
  constructor(private readonly config: AppConfig) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.config.apiBaseUrl}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${await idToken()}`,
          'X-Request-Id': crypto.randomUUID(),
          ...init.headers,
        },
      });
    } catch {
      throw new ApiError(0, 'NETWORK_ERROR', 'The service could not be reached. Check your connection and try again.');
    }

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = body.error ?? {};
      throw new ApiError(
        response.status,
        error.code ?? 'REQUEST_FAILED',
        error.message ?? 'The request could not be completed.',
        error.requestId ?? response.headers.get('X-Request-Id') ?? undefined,
      );
    }
    return body as T;
  }

  tasks() { return this.request<Page<Task>>('/tasks'); }
  members() { return this.request<Page<Member>>('/members'); }
  createTask(input: Pick<Task, 'title' | 'description' | 'dueDate'>) {
    return this.request<Task>('/tasks', { method: 'POST', body: JSON.stringify(input) });
  }
  updateTask(task: Task, input: TaskMetadataUpdate) {
    return this.request<Task>(`/tasks/${task.taskId}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...input, expectedVersion: task.version }),
    });
  }
  assign(taskId: string, userSub: string) {
    return this.request(`/tasks/${taskId}/assignments`, { method: 'POST', body: JSON.stringify({ userSub }) });
  }
  status(task: Task, status: Exclude<TaskStatus, 'CLOSED'>) {
    return this.request<Task>(`/tasks/${task.taskId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, expectedVersion: task.version }),
    });
  }
  close(task: Task) {
    return this.request<Task>(`/tasks/${task.taskId}/close`, {
      method: 'POST',
      body: JSON.stringify({ expectedVersion: task.version }),
    });
  }
}
