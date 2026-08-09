import { useCallback, useEffect, useMemo, useState } from 'react';
import { Api, ApiError, type Task } from './api';
import { confirm, login, logout, register, restoreUser, type User } from './auth';
import type { AppConfig } from './config';

type AuthMode = 'login' | 'signup' | 'confirm';
type SetUser = (user: User | null) => void;
type AdminProps = {
  api: Api;
  tasks: Task[];
  members: Awaited<ReturnType<Api['members']>>['items'];
  reload: () => Promise<void>;
  onError: (error: unknown) => void;
};

const allowedDomains = ['amalitech.com', 'amalitechtraining.org'];
const transitions: Record<Task['status'], Array<Exclude<Task['status'], 'CLOSED'>>> = {
  PENDING: ['IN_PROGRESS'],
  IN_PROGRESS: ['PENDING', 'COMPLETED'],
  COMPLETED: ['IN_PROGRESS'],
  CLOSED: [],
};

const errorText = (error: unknown) =>
  error instanceof ApiError && error.status === 401
    ? 'Your session has expired. Please sign in again.'
    : error instanceof ApiError && error.status === 403
      ? 'You are signed in but are not allowed to perform that action.'
      : error instanceof ApiError && error.status === 409
        ? 'This task changed in another session. The list was refreshed; review it and try again.'
        : error instanceof Error
          ? error.message
          : 'An unexpected error occurred.';

const validDomain = (email: string) =>
  allowedDomains.includes(email.trim().toLowerCase().split('@')[1] ?? '');

export default function App({ config }: { config: AppConfig }) {
  const api = useMemo(() => new Api(config), [config]);
  const [user, setUser] = useState<User | null | undefined>();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<Awaited<ReturnType<Api['members']>>['items']>([]);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setTasks((await api.tasks()).items);
      if (user?.isAdmin) setMembers((await api.members()).items);
    } catch (error) {
      setNotice(errorText(error));
    }
  }, [api, user?.isAdmin]);

  useEffect(() => {
    void restoreUser().then(setUser);
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  if (user === undefined) return <main><p>Restoring your session...</p></main>;
  if (!user) return <Auth onUser={setUser} onNotice={setNotice} notice={notice} />;

  return (
    <main>
      <header>
        <div>
          <h1>Task Manager</h1>
          <p>Signed in as {user.username} ({user.isAdmin ? 'Admin' : 'Member'})</p>
        </div>
        <button onClick={() => void logout().then(() => setUser(null))}>Log out</button>
      </header>
      {notice && <p role="alert" className="notice">{notice}</p>}
      {user.isAdmin && (
        <Admin
          api={api}
          tasks={tasks}
          members={members}
          reload={load}
          onError={(error) => setNotice(errorText(error))}
        />
      )}
      <TaskList
        api={api}
        tasks={tasks}
        admin={user.isAdmin}
        reload={load}
        onError={(error) => setNotice(errorText(error))}
      />
    </main>
  );
}

function Auth({ onUser, onNotice, notice }: { onUser: SetUser; onNotice: (notice: string) => void; notice: string }) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      if (mode === 'signup') {
        if (!validDomain(email)) throw new Error('Use an amalitech.com or amalitechtraining.org email address.');
        await register(email, password);
        setMode('confirm');
        onNotice('Check your email for the confirmation code.');
      } else if (mode === 'confirm') {
        await confirm(email, code);
        setMode('login');
        onNotice('Email confirmed. You can now sign in.');
      } else {
        onUser(await login(email, password));
      }
    } catch (error) {
      onNotice(errorText(error));
    }
  };

  return (
    <main className="auth">
      <h1>Task Manager</h1>
      <p>Sign in to access your assigned work.</p>
      {notice && <p role="alert" className="notice">{notice}</p>}
      <form onSubmit={submit}>
        <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
        {mode !== 'confirm' && (
          <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={12} required /></label>
        )}
        {mode === 'confirm' && (
          <label>Confirmation code<input value={code} onChange={(event) => setCode(event.target.value)} required /></label>
        )}
        <button type="submit">{mode === 'signup' ? 'Create account' : mode === 'confirm' ? 'Confirm email' : 'Sign in'}</button>
      </form>
      <p>
        {mode === 'login'
          ? <button className="link" onClick={() => setMode('signup')}>Need an account?</button>
          : <button className="link" onClick={() => setMode('login')}>Back to sign in</button>}
      </p>
    </main>
  );
}

function Admin({ api, tasks, members, reload, onError }: AdminProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [assignment, setAssignment] = useState('');
  const [editTaskId, setEditTaskId] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editDueDate, setEditDueDate] = useState('');

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await api.createTask({ title, description: description || undefined, dueDate: dueDate || undefined });
      setTitle('');
      setDescription('');
      setDueDate('');
      await reload();
    } catch (error) {
      onError(error);
    }
  };

  const chooseEditTask = (taskId: string) => {
    setEditTaskId(taskId);
    const task = tasks.find((candidate) => candidate.taskId === taskId);
    setEditTitle(task?.title ?? '');
    setEditDescription(task?.description ?? '');
    setEditDueDate(task?.dueDate ?? '');
  };

  const update = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const task = tasks.find((candidate) => candidate.taskId === editTaskId);
      if (!task) throw new Error('Select a task to edit.');
      await api.updateTask(task, {
        title: editTitle,
        description: editDescription || null,
        dueDate: editDueDate || null,
      });
      await reload();
    } catch (error) {
      onError(error);
      if (error instanceof ApiError && error.status === 409) await reload();
    }
  };

  const assign = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const [taskId, userSub] = assignment.split('|');
      if (!taskId || !userSub) throw new Error('Select a task and Member before assigning.');
      await api.assign(taskId, userSub);
      setAssignment('');
      await reload();
    } catch (error) {
      onError(error);
    }
  };

  return (
    <section>
      <h2>Admin workspace</h2>
      <form onSubmit={create}>
        <h3>Create task</h3>
        <label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} required /></label>
        <label>Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={4000} /></label>
        <label>Due date<input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
        <button>Create task</button>
      </form>

      <form onSubmit={update}>
        <h3>Edit task</h3>
        <label>
          Task
          <select value={editTaskId} onChange={(event) => chooseEditTask(event.target.value)} required>
            <option value="">Select a task</option>
            {tasks.map((task) => <option key={task.taskId} value={task.taskId}>{task.title}</option>)}
          </select>
        </label>
        <label>Title<input value={editTitle} onChange={(event) => setEditTitle(event.target.value)} maxLength={120} required /></label>
        <label>Description<textarea value={editDescription} onChange={(event) => setEditDescription(event.target.value)} maxLength={4000} /></label>
        <label>Due date<input type="date" value={editDueDate} onChange={(event) => setEditDueDate(event.target.value)} /></label>
        <button>Update task</button>
      </form>

      <form onSubmit={assign}>
        <h3>Assign task</h3>
        <label>
          Task and Member
          <select value={assignment} onChange={(event) => setAssignment(event.target.value)} required>
            <option value="">Select an assignment</option>
            {tasks.flatMap((task) => members.map((member) => (
              <option key={`${task.taskId}-${member.userSub}`} value={`${task.taskId}|${member.userSub}`}>
                {task.title} -&gt; {member.email}
              </option>
            )))}
          </select>
        </label>
        <button>Assign task</button>
      </form>
    </section>
  );
}

function TaskList({ api, tasks, admin, reload, onError }: { api: Api; tasks: Task[]; admin: boolean; reload: () => Promise<void>; onError: (error: unknown) => void }) {
  const change = async (task: Task, status: Task['status']) => {
    try {
      if (status === 'CLOSED') await api.close(task);
      else await api.status(task, status);
      await reload();
    } catch (error) {
      onError(error);
      await reload();
    }
  };

  return (
    <section>
      <h2>{admin ? 'All tasks' : 'My assigned tasks'}</h2>
      {tasks.length === 0 ? <p>No tasks are available.</p> : (
        <ul className="tasks">
          {tasks.map((task) => (
            <li key={task.taskId}>
              <h3>{task.title}</h3>
              <p>{task.description || 'No description'}</p>
              <p><strong>{task.status}</strong>{task.dueDate ? ` - Due ${task.dueDate}` : ''}</p>
              {task.status !== 'CLOSED' && (
                <div className="actions">
                  {transitions[task.status].map((status) => (
                    <button key={status} onClick={() => void change(task, status)}>Mark {status.replace('_', ' ')}</button>
                  ))}
                  {admin && <button onClick={() => void change(task, 'CLOSED')}>Close task</button>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
