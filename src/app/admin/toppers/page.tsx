'use client';
import { useEffect, useState } from 'react';
import { learningRequest } from '@/components/learning/use-learning';

type Advice = { id: string; title: string; content: string; display_name: string; status: string };
const url = '/api/admin/topper-advice';
export default function AdminToppersPage() {
  const [posts, setPosts] = useState<Advice[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void learningRequest(url, { signal: controller.signal }).then(data => setPosts(data.posts))
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, []);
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
    {error && <p role="alert" className="text-[#FF826C]">{error}</p>}
    {!posts && !error && <p role="status">Loading advice…</p>}
    {posts?.length === 0 && <p>No advice has been submitted.</p>}
    {posts?.map(post => <article key={post.id} className="space-y-2 rounded-xl border border-[#333643] bg-[#1D1F26] p-4">
      <h2 className="font-semibold">{post.title}</h2><p className="text-xs text-[#A78BFA]">{post.display_name} · {post.status}</p>
      <p className="whitespace-pre-wrap break-words text-sm">{post.content}</p>
      {post.status === 'pending' && <div className="flex gap-2">
        <button disabled={busy} className="rounded bg-[#B6F36A] px-3 py-2 text-sm font-bold text-black" onClick={() => void decide(post.id, 'published')}>Publish</button>
        <button disabled={busy} className="rounded border border-[#484A58] px-3 py-2 text-sm" onClick={() => void decide(post.id, 'rejected')}>Reject</button>
      </div>}
    </article>)}
  </section>;
}
