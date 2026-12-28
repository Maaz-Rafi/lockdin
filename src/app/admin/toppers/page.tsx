'use client';
import { useEffect, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { learningRequest } from '@/components/learning/use-learning';

type Advice = { id: string; title: string; content: string; display_name: string; status: string };
type AdvicePage = { posts: Advice[]; nextCursor: string | null };
const url = '/api/admin/topper-advice';
export default function AdminToppersPage() {
  const [posts, setPosts] = useState<Advice[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void learningRequest(url, { signal: controller.signal }).then((data: AdvicePage) => {
      setPosts(data.posts);
      setNextCursor(data.nextCursor);
    })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, []);
  async function loadMore() {
    if (busy || !nextCursor) return;
    setError(''); setBusy(true);
    try {
      const data: AdvicePage = await learningRequest(`${url}?after=${encodeURIComponent(nextCursor)}`);
      setPosts(posts => [...(posts ?? []), ...data.posts]);
      setNextCursor(data.nextCursor);
    } catch (error) { setError(error instanceof Error ? error.message : 'Older advice could not be loaded.'); }
    finally { setBusy(false); }
  }
  async function remove(post: Advice) {
    if (busy || !window.confirm(`Delete “${post.title}” and its discussion from Topper’s Corner?`)) return;
    setError(''); setBusy(true);
    try {
      await learningRequest(url, { method: 'DELETE', body: JSON.stringify({ id: post.id }) });
      setPosts(posts => posts?.filter(item => item.id !== post.id) ?? null);
    } catch (error) { setError(error instanceof Error ? error.message : 'The advice could not be deleted.'); }
    finally { setBusy(false); }
  }
  async function decide(id: string, status: 'published' | 'rejected') {
    setError(''); setBusy(true);
    try {
      await learningRequest(url, { method: 'PATCH', body: JSON.stringify({ id, status }) });
      setPosts(posts => posts?.map(post => post.id === id ? { ...post, status } : post) ?? null);
    } catch (error) { setError(error instanceof Error ? error.message : 'The decision could not be saved.'); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4">
    <h1 className="text-2xl font-bold">Topper’s Corner</h1>
    {error && <p role="alert" className="text-[var(--danger)]">{error}</p>}
    {!posts && !error && <Shimmer label="Loading advice…" />}
    {posts?.length === 0 && !nextCursor && <p>No advice posts to review.</p>}
    {posts?.map(post => <article key={post.id} className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
      <h2 className="font-semibold">{post.title}</h2><p className="text-xs text-[var(--accent-text)]">{post.display_name} · {post.status}</p>
      <p className="whitespace-pre-wrap break-words text-sm">{post.content}</p>
      <div className="flex flex-wrap gap-2">
        {post.status === 'pending' && <>
          <button disabled={busy} className="rounded bg-[var(--accent)] px-3 py-2 text-sm font-bold text-[var(--on-accent)]" onClick={() => void decide(post.id, 'published')}>Publish</button>
          <button disabled={busy} className="rounded border border-[var(--line-strong)] px-3 py-2 text-sm" onClick={() => void decide(post.id, 'rejected')}>Reject</button>
        </>}
        <button disabled={busy} className="rounded border border-[var(--danger)] bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger-text)]" onClick={() => void remove(post)}>Delete advice</button>
      </div>
    </article>)}
    {nextCursor && <button disabled={busy} className="rounded border border-[var(--line-strong)] px-3 py-2 text-sm" onClick={() => void loadMore()}>Load more</button>}
  </section>;
}
