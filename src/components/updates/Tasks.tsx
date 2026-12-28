'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { ArrowDown, ArrowUp, CheckSquare } from 'lucide-react';
import { asText, button, card, field, hubFetch, Label, primary } from '@/components/hub/ui';
import { kolkataDate, type Task } from '@/lib/student-updates';

const api = '/api/student/tasks';
const views = ['All', 'Today', 'Upcoming', 'Completed'] as const;
type Subject = { id: string; name: string };
type Undo = { label: string; payload: Record<string, unknown> };

export function Tasks({ subjects, variant = 'full' }: { subjects: Subject[]; variant?: 'full' | 'compact' }) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [view, setView] = useState<(typeof views)[number]>('Today');
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState(false);
  const [title, setTitle] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [today, setToday] = useState(() => kolkataDate());

  useEffect(() => {
    const controller = new AbortController();
    let lastAt = 0;
    const refresh = (force = false) => {
      const now = Date.now();
      if (!force && now - lastAt < 20000) return;
      lastAt = now;
      setToday(kolkataDate());
      void hubFetch<{ tasks: Task[] }>(api, undefined, controller.signal)
        .then((data) => setTasks(data.tasks))
        .catch(() => {
          if (!controller.signal.aborted) setError("That didn't load. Try again?");
        });
    };
    const passive = () => refresh(false);
    const timer = window.setTimeout(() => refresh(true), 0);
    window.addEventListener('focus', passive);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', passive);
      controller.abort();
    };
  }, []);

  const change = async (input: Record<string, unknown>, undoAction?: Undo) => {
    if (busy) return false;
    setBusy(true);
    setError('');
    try {
      await hubFetch(api, input);
      const data = await hubFetch<{ tasks: Task[] }>(api);
      setTasks(data.tasks);
      setUndo(undoAction ?? null);
      return true;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Task change failed.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async (event: FormEvent<HTMLFormElement>, task?: Task) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (
      await change({
        action: task ? 'edit' : 'create',
        id: task?.id,
        title: task ? asText(data, 'title') : title,
        description: asText(data, 'description'),
        subject_id: asText(data, 'subject'),
        due_date: asText(data, 'date'),
        priority: asText(data, 'priority') || 'medium',
      })
    ) {
      if (task) setEditing(null);
      else {
        setTitle('');
        form.reset();
      }
    }
  };

  const due = (tasks ?? []).filter((task) => task.due_date === today);
  const done = due.filter((task) => task.completed).length;
  const needle = query.trim().toLowerCase();
  const visible = (tasks ?? []).filter((task) => {
    const date = task.due_date;
    const match =
      view === 'All' ||
      (view === 'Completed' && task.completed) ||
      (view === 'Upcoming' && !task.completed && date && date > today) ||
      (view === 'Today' && (date === today || (!task.completed && (!date || date < today))));
    return match && (!needle || (task.title + ' ' + task.description).toLowerCase().includes(needle));
  });

  return (
    <section className={`${card} grid gap-4`} aria-labelledby="tasks-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="tasks-title" className={`${variant === 'compact' ? 'type-card-title' : 'type-section-title'} flex items-center gap-2 text-[var(--text)]`}>
          {variant === 'full' && <CheckSquare size={20} strokeWidth={1.5} className="text-[var(--accent)]" aria-hidden="true" />}
          My Tasks
        </h2>
        <span className="text-xs font-medium tabular-nums text-[var(--text-2)]">
          {variant === 'compact' ? `${done} of ${due.length} today` : `${done} of ${due.length} due today`}
        </span>
      </div>

      {/* Inline add field */}
      <form className="grid gap-2" onSubmit={(event) => void save(event)}>
        <div className="flex gap-2">
          <input
            aria-label="New task title"
            className={field}
            required
            maxLength={160}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Add a task..."
          />
          <button className={`${primary} shrink-0`} disabled={busy || !title.trim()}>
            Add
          </button>
        </div>
        {variant === 'full' && (
          <>
            <button
              type="button"
              aria-expanded={options}
              className="justify-self-start min-h-11 px-1 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
              onClick={() => setOptions(!options)}
            >
              {options ? 'Hide options' : 'Subject, due date & priority'}
            </button>
            <div hidden={!options}>
              <TaskFields subjects={subjects} />
            </div>
          </>
        )}
      </form>

      {variant === 'full' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-1" aria-label="Task filters">
            {views.map((item) => (
              <button
                type="button"
                key={item}
                aria-pressed={view === item}
                onClick={() => setView(item)}
                className={`min-h-9 rounded-lg px-3 text-xs font-medium transition-colors ${
                  view === item
                    ? 'bg-[var(--accent-soft)] text-[var(--text)]'
                    : 'text-[var(--text-2)] hover:text-[var(--text)]'
                }`}
              >
                {item}
              </button>
            ))}
          </div>
          <input
            type="search"
            aria-label="Search tasks"
            className={`${field} sm:max-w-56`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter tasks..."
          />
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      {!tasks && !error && <Shimmer label="Loading tasks…" />}
      {tasks && !visible.length && <p className="text-sm text-[var(--text-2)]">Nothing due. Suspicious.</p>}

      {visible.length > 0 && (
        <ul className="divide-y divide-[var(--line)] max-h-[28rem] overflow-auto">
          {visible.map((task) => (
            <li key={task.id} className="py-3 first:pt-0 last:pb-0">
              {editing === task.id ? (
                <form className="grid gap-2" onSubmit={(event) => void save(event, task)}>
                  <Label text="Task title">
                    <input className={field} name="title" required maxLength={160} defaultValue={task.title} />
                  </Label>
                  <TaskFields subjects={subjects} task={task} />
                  <div className="flex gap-2">
                    <button className={primary} disabled={busy}>
                      Save task
                    </button>
                    <button className={button} type="button" onClick={() => setEditing(null)}>
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
                      <input
                        type="checkbox"
                        checked={task.completed}
                        className="mt-1 h-4 w-4 accent-[var(--accent)]"
                        disabled={busy}
                        onChange={() =>
                          void change(
                            { action: 'complete', id: task.id, completed: !task.completed },
                            { label: 'Completion changed.', payload: { action: 'complete', id: task.id, completed: task.completed } },
                          )
                        }
                      />
                      <span className={`min-w-0 break-words pt-0.5 ${task.completed ? 'line-through text-[var(--text-3)]' : 'text-[var(--text)]'}`}>
                        {task.title}
                      </span>
                    </label>
                    {task.description && (
                      <p className="pl-7 whitespace-pre-wrap break-words text-xs text-[var(--text-2)]">{task.description}</p>
                    )}
                    <div className="pl-7 mt-1 flex flex-wrap gap-2 text-xs text-[var(--text-2)]">
                      <span
                        className={
                          task.priority === 'high'
                            ? 'text-[var(--danger)]'
                            : task.priority === 'low'
                              ? 'text-[var(--text-3)]'
                              : 'text-[var(--accent)]'
                        }
                      >
                        {task.priority} priority
                      </span>
                      {task.subject_id && <span>{subjects.find((subject) => subject.id === task.subject_id)?.name}</span>}
                      {task.due_date && (
                        <time
                          dateTime={task.due_date}
                          className={!task.completed && task.due_date < today ? 'text-[var(--danger)]' : ''}
                        >
                          {!task.completed && task.due_date < today ? 'Overdue · ' : ''}
                          {task.due_date}
                        </time>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1 pl-7 sm:pl-0 shrink-0">
                    <button
                      type="button"
                      className="grid min-h-11 min-w-11 place-items-center rounded-lg text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--text)] disabled:opacity-40"
                      disabled={busy || tasks?.[0]?.id === task.id}
                      aria-label={`Move ${task.title} up`}
                      onClick={() => void change({ action: 'up', id: task.id })}
                    >
                      <ArrowUp size={16} strokeWidth={1.5} />
                    </button>
                    <button
                      type="button"
                      className="grid min-h-11 min-w-11 place-items-center rounded-lg text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--text)] disabled:opacity-40"
                      disabled={busy || tasks?.at(-1)?.id === task.id}
                      aria-label={`Move ${task.title} down`}
                      onClick={() => void change({ action: 'down', id: task.id })}
                    >
                      <ArrowDown size={16} strokeWidth={1.5} />
                    </button>
                    <button
                      type="button"
                      className="min-h-11 px-2.5 rounded-lg text-xs font-medium text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--text)]"
                      onClick={() => setEditing(task.id)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="min-h-11 px-2.5 rounded-lg text-xs font-medium text-[var(--danger)] hover:bg-[var(--surface-3)] disabled:opacity-40"
                      disabled={busy}
                      onClick={() =>
                        void change(
                          { action: 'delete', id: task.id },
                          { label: 'Task deleted.', payload: { action: 'restore', id: task.id } },
                        )
                      }
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {undo && (
        <div className="flex items-center gap-2 text-xs text-[var(--text-2)]" role="status">
          <span>{undo.label}</span>
          <button type="button" className={button} disabled={busy} onClick={() => void change(undo.payload)}>
            Undo
          </button>
        </div>
      )}

      {tasks?.some((task) => task.completed) && (
        <button
          type="button"
          className={`${button} justify-self-start`}
          disabled={busy}
          onClick={() => void change({ action: 'clear' })}
        >
          Clear completed
        </button>
      )}
    </section>
  );
}

function TaskFields({ subjects, task }: { subjects: Subject[]; task?: Task }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3 pt-1">
      <Label text="Subject">
        <select className={field} name="subject" defaultValue={task?.subject_id ?? ''}>
          <option value="">No subject</option>
          {subjects.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </Label>
      <Label text="Due date">
        <input className={field} name="date" type="date" defaultValue={task?.due_date ?? ''} />
      </Label>
      <Label text="Priority">
        <select className={field} name="priority" defaultValue={task?.priority ?? 'medium'}>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      </Label>
      <div className="sm:col-span-3">
        <Label text="Description">
          <textarea className={field} name="description" maxLength={1500} defaultValue={task?.description ?? ''} />
        </Label>
      </div>
    </div>
  );
}
