'use client';
import { useCallback, useEffect, useState } from 'react';
import { activeEntitlement } from '@/lib/learning/policy.mjs';
import type { Entitlement } from '@/lib/learning/types';
import type { Profile } from '@/types';
import { learningRequest } from './use-learning';
const localDate = (value: string) =>
  new Date(value)
    .toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' })
    .replace(' ', 'T')
    .slice(0, 16);
export function SubscriptionManager({ users }: { users: Profile[] }) {
  const [grants, setGrants] = useState<Entitlement[]>([]),
    [student, setStudent] = useState(''),
    [start, setStart] = useState(''),
    [end, setEnd] = useState(''),
    [note, setNote] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(0);
  const load = useCallback(async () => {
    try {
      const value = await learningRequest('/api/admin/learning/entitlements');
      setGrants(value.records);
      setError('');
    } catch (error) {
      setError(
        error instanceof Error ? error.message : 'Subscriptions unavailable.',
      );
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    learningRequest('/api/admin/learning/entitlements', {
      signal: controller.signal,
    })
      .then((value) => {
        setGrants(value.records);
        setClock(Date.now());
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    const timer = setInterval(() => setClock(Date.now()), 15000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);
  function choose(id: string) {
    setStudent(id);
    const value = grants.find((g) => g.student_id === id);
    setStart(
      value ? localDate(value.starts_at) : localDate(new Date().toISOString()),
    );
    setEnd(value ? localDate(value.expires_at) : '');
    setNote(value?.note || '');
  }
  async function save(revoke = false) {
    setBusy(true);
    setError('');
    try {
      if (!student || !start || !end)
        throw new Error('Choose a student, start, and expiry date.');
      await learningRequest('/api/admin/learning/entitlements', {
        method: 'POST',
        body: JSON.stringify({
          student_id: student,
          starts_at: new Date(start + ':00+05:30').toISOString(),
          expires_at: new Date(end + ':00+05:30').toISOString(),
          revoked_at: revoke ? new Date().toISOString() : null,
          note,
        }),
      });
      await load();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : 'Subscription was not saved.',
      );
    } finally {
      setBusy(false);
    }
  }
  const field =
    'w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2 text-sm';
  return (
    <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-4">
      <h2 className="text-lg font-medium">Subscription access</h2>
      <p className="text-xs text-[var(--text-2)]">
        Manual, time-limited access to all premium subjects and AI tools.
        Approval alone does not grant paid access. No payment or checkout is
        simulated.
      </p>
      {error && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <label className="text-xs text-[var(--text-2)]">
          Student
          <select
            aria-label="Subscription student"
            required
            className={field}
            value={student}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">Choose student…</option>
            {users
              .filter((u) => u.role === 'student')
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.email} ({u.status})
                </option>
              ))}
          </select>
        </label>
        <label className="text-xs text-[var(--text-2)]">
          Access note
          <input
            aria-label="Subscription note"
            className={field}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <label className="text-xs text-[var(--text-2)]">
          Starts · Asia/Kolkata
          <input
            aria-label="Subscription starts"
            required
            type="datetime-local"
            className={field}
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label className="text-xs text-[var(--text-2)]">
          Expires · Asia/Kolkata
          <input
            aria-label="Subscription expires"
            required
            type="datetime-local"
            className={field}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button
            disabled={busy}
            className="rounded-lg bg-[var(--accent)] px-3 py-2 text-xs text-[var(--on-accent)] disabled:opacity-40"
          >
            {busy ? 'Saving…' : 'Grant / renew access'}
          </button>
          <button
            type="button"
            disabled={
              busy || !student || !grants.some((g) => g.student_id === student)
            }
            onClick={() => void save(true)}
            className="rounded-lg border border-[var(--line)] px-3 py-2 text-xs disabled:opacity-40"
          >
            Revoke subscription
          </button>
        </div>
      </form>
      <div className="space-y-2">
        {grants.map((grant) => (
          <div
            key={grant.student_id}
            className="flex flex-wrap justify-between gap-2 border-t border-[var(--line)] py-2 text-xs"
          >
            <span>
              {users.find((u) => u.id === grant.student_id)?.email ||
                'Student account'}
            </span>
            <span
              className={
                activeEntitlement(grant, clock)
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--text-2)]'
              }
            >
              {activeEntitlement(grant, clock)
                ? 'Active'
                : grant.revoked_at
                  ? 'Revoked'
                  : Date.parse(grant.starts_at) > clock
                    ? 'Scheduled'
                    : 'Expired'}{' '}
              · Expires {localDate(grant.expires_at).replace('T', ' ')} IST
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
