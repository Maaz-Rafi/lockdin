'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { Heart, MessageCircle, Plus, Trophy } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { PageShell } from '@/components/layout/PageShell';
import { useAIAvailability } from '@/components/ai/use-ai-availability';
import { StudentAvatar } from '@/components/ui/StudentAvatar';
import { LazyGuideMarkdown as GuideMarkdown } from '@/components/guide/LazyGuideMarkdown';
import { learningRequest, useLearningCatalog } from './use-learning';

type Post = { id: string; title: string; content: string; subject_id: string | null; display_name: string;
  own: boolean; liked: boolean; likes: number; resolved: boolean; accepted_id: string | null; tags: string[];
  avatarKey?: string | null; avatarUrl?: string | null; avatarStatus?: 'preset' | 'approved' | 'rejected' | null };
type Reply = { id: string; parent_id: string | null; display_name: string; content: string | null; own: boolean;
  avatarKey?: string | null; avatarUrl?: string | null; avatarStatus?: 'preset' | 'approved' | 'rejected' | null };
const field = 'w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] p-2.5 text-sm';
const action = 'rounded-lg border border-[var(--line-strong)] px-3 py-2 text-xs hover:border-[var(--accent)] disabled:opacity-50';
const primary = 'rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--on-accent)] disabled:opacity-50';

export function CommunityFeed({ kind }: { kind: 'topper' | 'doubt' }) {
  const linkedId = useSearchParams().get('id');
  return <CommunityFeedView key={linkedId ?? 'feed'} kind={kind} linkedId={linkedId} />;
}

function CommunityFeedView({ kind, linkedId }: { kind: 'topper' | 'doubt'; linkedId: string | null }) {
  const topper = kind === 'topper';
  const api = topper ? '/api/student/toppers' : '/api/student/doubts';
  const { data: catalog, error: catalogError } = useLearningCatalog();
  const [posts, setPosts] = useState<Post[]>([]);
  const [active, setActive] = useState<string | null>(linkedId);
  const [linkedOnly, setLinkedOnly] = useState(Boolean(linkedId));
  const [replies, setReplies] = useState<Reply[]>([]);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [writing, setWriting] = useState(false);
  const [editing, setEditing] = useState<Post | null>(null);
  const draftId = useRef<{ signature: string; id: string } | null>(null);
  const editor = useRef<HTMLFormElement>(null);
  const [replyText, setReplyText] = useState('');
  const [parent, setParent] = useState<Reply | null>(null);
  const [loadedThread, setLoadedThread] = useState<string | null>(null);
  const [hints, setHints] = useState<Record<string, string>>({});
  const aiAvailability = useAIAvailability();
  const aiBlocked = aiAvailability.loaded && !aiAvailability.enabled;

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ filter, page: String(page), q: search });
    if (linkedOnly && linkedId) query.set('id', linkedId);
    const timer = window.setTimeout(() => {
      setLoading(true);
      void learningRequest(`${api}?${query}`, { signal: controller.signal })
        .then(data => { if (!controller.signal.aborted) { setPosts(data.posts); setMore(data.hasMore); } })
        .catch(error => { if (!controller.signal.aborted) setError(error.message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [api, filter, linkedId, linkedOnly, page, revision, search]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void learningRequest(`${api}?id=${encodeURIComponent(active)}`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) { setReplies(data.replies); setLoadedThread(active); } })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [active, api, revision]);

  async function mutate(input: { action: string; [key: string]: unknown }) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await learningRequest(api, { method: 'POST', body: JSON.stringify(input) });
      if (!topper && ['create', 'resolve', 'delete'].includes(input.action)) window.dispatchEvent(new Event('student-xp-changed'));
      setRevision(current => current + 1);
      return true;
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Your change could not be saved.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function savePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (!topper && !editing) {
      const signature = JSON.stringify(values);
      if (draftId.current?.signature !== signature) draftId.current = { signature, id: crypto.randomUUID() };
    }
    if (await mutate({ action: editing ? 'edit' : 'create', id: editing?.id ?? draftId.current?.id, ...values })) {
      draftId.current = null;
      setWriting(false);
      setEditing(null);
      if (editing) { setNotice('Doubt updated.'); return; }
      if (topper) setNotice('Advice submitted for review.');
      else { setFilter('mine'); setSearch(''); setPage(0); setLinkedOnly(false); }
    }
  }

  async function deleteDoubt(post: Post) {
    if (!window.confirm('Delete this doubt and hide its discussion? Any XP from this doubt will be removed.')) return;
    if (await mutate({ action: 'delete', id: post.id })) {
      setPosts(items => items.filter(item => item.id !== post.id));
      if (active === post.id) setActive(null);
      if (linkedOnly) setLinkedOnly(false);
      if (editing?.id === post.id) { setEditing(null); setWriting(false); }
      setNotice('Doubt deleted.');
    }
  }

  function renderReply(post: Post, reply: Reply) {
    return <div className="space-y-2 rounded-lg bg-[var(--surface-2)] p-3">
      {reply.content === null ? <p className="text-xs text-[var(--text-2)]">Comment deleted</p> : <>
        <div className="flex items-center gap-2 text-xs font-semibold">
          <StudentAvatar
            name={reply.display_name}
            seed={reply.display_name}
            avatarKey={reply.avatarKey}
            avatarUrl={reply.avatarUrl}
            avatarStatus={reply.avatarStatus}
            size="xs"
          />
          <span>{reply.display_name}</span>
          {post.accepted_id === reply.id && <span className="ml-1 text-[var(--success-text)]">Accepted answer</span>}
        </div>
        <p className="whitespace-pre-wrap break-words text-sm">{reply.content}</p>
        <div className="flex flex-wrap gap-2">
          {topper && !reply.parent_id && <button className={action} onClick={() => setParent(reply)}>Reply</button>}
          {topper && reply.own && <button className={action} disabled={busy}
            onClick={() => void mutate({ action: 'deleteReply', id: post.id, replyId: reply.id })}>Delete</button>}
          {!topper && post.own && post.accepted_id !== reply.id && <button className={action} disabled={busy}
            onClick={() => void mutate({ action: 'resolve', id: post.id, resolved: true, replyId: reply.id })}>Accept answer</button>}
        </div>
      </>}
    </div>;
  }

  return <PageShell>
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold">{topper ? <Trophy size={22} /> : <MessageCircle size={22} />}
          {topper ? 'Topper’s Corner' : 'Doubt Drop'}</h1>
        <button className={primary} onClick={() => { setEditing(null); setWriting(current => editing ? true : !current); }}><Plus className="mr-1 inline" size={15} />{topper ? 'Submit advice' : 'Ask a doubt'}</button>
      </header>
      {(error || (writing && catalogError)) && <p role="alert" className="text-sm text-[var(--danger-text)]">{error || catalogError}</p>}
      {notice && <p role="status" className="text-sm text-[var(--accent-text)]">{notice}</p>}
      {writing && <form ref={editor} key={editing?.id ?? 'new'} onSubmit={savePost} className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
        <label className="block space-y-1"><span className="text-sm">Subject</span>
          <select className={field} name="subjectId" required defaultValue={editing?.subject_id ?? ''}>
            <option value="" disabled>Choose a subject</option>
            {catalog?.subjects.map(subject => <option value={subject.id} key={subject.id}>{subject.name}</option>)}
          </select>
        </label>
        <label className="block space-y-1"><span className="text-sm">Title</span><input className={field} required maxLength={200} name="title" defaultValue={editing?.title} /></label>
        <label className="block space-y-1"><span className="text-sm">{topper ? 'Advice' : 'Question details'}</span>
          <textarea className={field} required maxLength={6000} name="content" rows={4} defaultValue={editing?.content} />
        </label>
        {topper ? <label className="block space-y-1"><span className="text-sm">Display name (optional)</span><input className={field} name="pseudonym" maxLength={100} /></label>
          : <label className="block space-y-1"><span className="text-sm">Tags (optional, separated by commas)</span><input className={field} name="tags" maxLength={200} defaultValue={editing?.tags.join(', ')} /></label>}
        <div className="flex gap-2"><button className={primary} disabled={busy || !catalog?.subjects.length}>{editing ? 'Save changes' : 'Submit'}</button>
          <button type="button" className={action} onClick={() => { setWriting(false); setEditing(null); }}>Cancel</button></div>
      </form>}
      {linkedOnly && <button className={action} onClick={() => setLinkedOnly(false)}>Back to all {topper ? 'posts' : 'doubts'}</button>}
      {!topper && !linkedOnly && <div className="space-y-3">
        <input className={field} type="search" aria-label="Search doubts" placeholder="Search doubts" value={search}
          onChange={event => { setSearch(event.target.value); setPage(0); }} />
        <div className="flex flex-wrap gap-2">{Object.entries({ all:'All', open:'Unanswered', resolved:'Resolved', mine:'Your doubts' }).map(([value,label]) =>
          <button key={value} aria-pressed={filter === value} className={filter === value ? primary : action}
            onClick={() => { setFilter(value); setPage(0); setActive(null); }}>{label}</button>)}</div>
      </div>}
      {loading && !posts.length && <Shimmer label={topper ? 'Loading advice…' : 'Loading doubts…'} />}
      {!loading && !posts.length && !error && <p className="text-sm text-[var(--text-2)]">{topper ? 'No advice has been published.' : 'No doubts match this view.'}</p>}
      {posts.map(post => <article key={post.id} className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--accent-text)]">
          <StudentAvatar
            name={post.display_name}
            seed={post.display_name}
            avatarKey={post.avatarKey}
            avatarUrl={post.avatarUrl}
            avatarStatus={post.avatarStatus}
            size="xs"
          />
          <span className="font-semibold text-[var(--text)]">{post.display_name}</span>
          <span>· {catalog?.subjects.find(subject => subject.id === post.subject_id)?.name}</span>
          {!topper && post.resolved && <span className="text-[var(--success-text)] font-semibold">Resolved</span>}
        </div>
        <h2 className="text-lg font-semibold">{post.title}</h2>
        <p className="whitespace-pre-wrap break-words text-sm text-[var(--text-2)]">{post.content}</p>
        {!!post.tags.length && <p className="text-xs text-[var(--text-2)]">{post.tags.join(' · ')}</p>}
        <div className="flex flex-wrap gap-2">
          <button className={action} aria-label={post.liked ? 'Unlike' : 'Like'} aria-pressed={post.liked} disabled={busy}
            onClick={() => void mutate({ action:'like', id:post.id, liked:!post.liked })}>
            <Heart size={15} className="mr-1 inline" fill={post.liked ? 'currentColor' : 'none'} />{post.likes}
          </button>
          <button className={action} aria-expanded={active === post.id} onClick={() => {
            setActive(active === post.id ? null : post.id); setParent(null); setReplyText('');
          }}>{topper ? 'Comments' : 'Answers'}</button>
          {!topper && post.own && <button className={action} disabled={busy}
            onClick={() => void mutate({ action:'resolve', id:post.id, resolved:!post.resolved })}>{post.resolved ? 'Reopen doubt' : 'Mark resolved'}</button>}
          {!topper && <button className={action} disabled={busy || aiBlocked} title={aiBlocked ? (aiAvailability.message ?? 'Lockie’s explanations are temporarily unavailable.') : undefined} onClick={async () => {
            setBusy(true); setError('');
            try {
              const res = await learningRequest(api, { method: 'POST', body: JSON.stringify({ action: 'aiHint', id: post.id }) });
              setHints(prev => ({ ...prev, [post.id]: res.hint }));
            } catch (err) { setError(err instanceof Error ? err.message : 'Lockie could not answer. Please try again.'); }
            finally { setBusy(false); }
          }}>{aiBlocked ? 'Lockie is unavailable' : 'Let Lockie explain'}</button>}
        </div>
        {!topper && aiBlocked && <p className="text-xs text-[var(--warning-text)]">{aiAvailability.message ?? 'Lockie’s explanations are temporarily unavailable.'}</p>}
        {!topper && hints[post.id] && <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-2)] p-3 text-sm text-[var(--text)]"><strong className="mb-1 block">Lockie explains:</strong><GuideMarkdown content={hints[post.id]} /></div>}
        {!topper && post.own && <div className="flex gap-2">
          <button type="button" className={action} disabled={busy || !catalog} onClick={() => {
            setEditing(post); setWriting(true);
            requestAnimationFrame(() => editor.current?.querySelector<HTMLInputElement>('input[name="title"]')?.focus());
          }}>Edit doubt</button>
          <button type="button" className={action + ' text-[var(--danger-text)]'} disabled={busy} onClick={() => void deleteDoubt(post)}>Delete doubt</button>
        </div>}
        {active === post.id && <div className="space-y-3 border-t border-[var(--line)] pt-4">
          {loadedThread !== post.id ? <Shimmer label="Loading discussion…" kind="text" /> :
            replies.filter(reply => !reply.parent_id).map(reply => <div className="space-y-2" key={reply.id}>
              {renderReply(post, reply)}
              {replies.filter(child => child.parent_id === reply.id).map(child => <div key={child.id} className="ml-5 border-l border-[var(--line)] pl-3">{renderReply(post, child)}</div>)}
            </div>)}
          <form className="space-y-2" onSubmit={async event => {
            event.preventDefault();
            if (await mutate({ action:'reply', id:post.id, content:replyText, parentId:parent?.id })) {
              setReplyText(''); setParent(null);
            }
          }}>
            {parent && <p className="text-xs">Replying to {parent.display_name} <button type="button" className={action} onClick={() => setParent(null)}>Cancel reply</button></p>}
            <textarea className={field} aria-label={topper ? 'Write a comment' : 'Write an answer'}
              placeholder={topper ? 'Write a comment' : 'Write an answer'} required maxLength={2500} rows={2}
              value={replyText} onChange={event => setReplyText(event.target.value)} />
            <button className={primary} disabled={busy || !replyText.trim()}>{parent ? 'Post reply' : topper ? 'Post comment' : 'Post answer'}</button>
          </form>
        </div>}
      </article>)}
      {(more || page > 0) && <div className="flex gap-2">
        <button className={action} disabled={!page || loading} onClick={() => setPage(value => value - 1)}>Previous</button>
        <button className={action} disabled={!more || loading} onClick={() => setPage(value => value + 1)}>Next</button>
      </div>}
    </section>
  </PageShell>;
}
