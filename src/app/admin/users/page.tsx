'use client';
import { useEffect, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { SubscriptionManager } from '@/components/learning/SubscriptionManager';
import { useAdminSemester } from '@/components/admin/AdminSemesterContext';
import { StudentAvatar } from '@/components/ui/StudentAvatar';
import { CollegeLogin } from '@/components/admin/CollegeLogin';
import type { Profile } from '@/types';

async function fetchUsers(signal?: AbortSignal): Promise<Profile[]> {
  const response = await fetch('/api/admin/users', { cache: 'no-store', signal });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not load students.');
  return data.users;
}

export default function AdminUsersPage() {
  const { batches } = useAdminSemester();
  const [users, setUsers] = useState<Profile[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const load = async () => {
    try {
      setUsers(await fetchUsers());
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not load students.'); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    const controller = new AbortController();
    fetchUsers(controller.signal).then(setUsers).catch(error => {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not load students.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);
  async function change(user: Profile) {
    setSaving(user.id); setError('');
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: user.status === 'approved' ? 'suspended' : 'approved' }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Student access could not be updated.');
      setUsers(current => current.map(item => item.id === user.id ? data.user : item));
    } catch (error) { setError(error instanceof Error ? error.message : 'Student access could not be updated.'); }
    finally { setSaving(null); }
  }
  async function changeBatch(user: Profile, batchId: string) {
    if (!batchId) return;
    setSaving(user.id); setError('');
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batch_id: batchId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Batch assignment could not be updated.');
      setUsers(current => current.map(item => item.id === user.id ? data.user : item));
    } catch (error) { setError(error instanceof Error ? error.message : 'Batch assignment could not be updated.'); }
    finally { setSaving(null); }
  }
  async function resetAvatar(user: Profile) {
    setSaving(user.id); setError('');
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset-avatar' }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Avatar could not be reset.');
      setUsers(current => current.map(item => item.id === user.id ? data.user : item));
    } catch (error) { setError(error instanceof Error ? error.message : 'Avatar could not be reset.'); }
    finally { setSaving(null); }
  }
  const approvedCount = users.filter((u) => u.status === 'approved').length;
  const pendingCount = users.filter((u) => u.status === 'pending').length;
  const restrictedCount = users.filter((u) => ['suspended', 'banned'].includes(u.status)).length;
  return <div className="space-y-6">
    <h1 className="text-2xl font-bold">Student Access</h1>
    <p className="text-sm text-[var(--text-2)]">Students get in with a verified TAPMI Bengaluru email. Suspend an account to block access or restore a suspended account.</p>
    <CollegeLogin onChange={() => void load()} />
    {!loading && !error && (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="text-xs text-[var(--text-2)]">Approved students</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-[var(--text)]">{approvedCount}</div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="text-xs text-[var(--text-2)]">Pending approval</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-[var(--accent-text)]">{pendingCount}</div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="text-xs text-[var(--text-2)]">Suspended / banned</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-[var(--danger-text)]">{restrictedCount}</div>
        </div>
      </div>
    )}
    <button onClick={() => { setLoading(true); setError(''); void load(); }} disabled={loading || saving !== null} className="p-2 rounded border border-[var(--line)]">Refresh students</button>
    {error && <p role="alert" className="text-sm text-[var(--danger-text)]">{error}</p>}
    {loading ? <Shimmer label="Loading students…" rows={6} /> : !error && !users.length ? <p>No activity yet — no students have signed in.</p> : null}
    {!!users.length && <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr><th className="p-3">Student</th><th className="p-3">Batch</th><th className="p-3">Status</th><th className="p-3">Action</th></tr></thead>
      <tbody>{users.map(user => <tr key={user.id} className="border-t border-[var(--line)]">
        <td className="p-3">
          <div className="flex items-center gap-2.5">
            <StudentAvatar
              name={user.full_name || user.email}
              seed={user.id}
              avatarKey={user.avatar_key}
              avatarUrl={user.avatar_url}
              avatarStatus={user.avatar_status}
              size="sm"
            />
            <div>
              <div>{user.full_name || user.email}</div>
              <div className="text-xs text-[var(--text-2)]">{user.email}</div>
            </div>
          </div>
        </td>
        <td className="p-3">
          {user.role === 'student' && batches.length > 0 ? (
            <select
              aria-label={`Batch for ${user.full_name || user.email}`}
              disabled={saving !== null || loading}
              value={user.batch_id || ''}
              onChange={(e) => void changeBatch(user, e.target.value)}
              className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text)]"
            >
              <option value="">Unassigned</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-[var(--text-2)]">—</span>
          )}
        </td>
        <td className="p-3">{user.status}</td>
        <td className="p-3">
          <div className="flex flex-wrap items-center gap-2">
            {user.role === 'student' && ['suspended', 'approved'].includes(user.status) && (
              <button disabled={saving !== null || loading} onClick={() => change(user)} className="p-2 rounded bg-[var(--accent)] text-[var(--on-accent)] disabled:opacity-50">{saving === user.id ? 'Saving…' : user.status === 'approved' ? 'Suspend' : 'Restore'}</button>
            )}
            {user.role === 'student' && user.avatar_status === 'approved' && (
              <button disabled={saving !== null || loading} onClick={() => void resetAvatar(user)} className="p-2 rounded border border-[var(--line)] text-xs font-medium hover:border-[var(--danger)] disabled:opacity-50">Reset avatar</button>
            )}
          </div>
        </td>
      </tr>)}</tbody>
    </table></div>}
    <SubscriptionManager users={users}/>
  </div>;
}
