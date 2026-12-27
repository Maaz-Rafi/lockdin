'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { GuideMarkdown } from '@/components/guide/GuideMarkdown';
import { learningRequest } from '@/components/learning/use-learning';

type Mode = 'eli5' | 'exam_answer';
type Reply = { content: string; readable: boolean; entitlement?: { trialCreditsRemaining?: number; monthlyFreeRemaining?: number; accessSource?: string | null } };
type Result = { key: string; reply?: Reply; error?: string };

/** Explains only the slide on screen. It writes a new answer only when the student asks for one. */
export function SlideExplanation({ resourceId, page, word, asked, onWholeFile }: {
  resourceId: string;
  page: number;
  word: string;
  /** The page the student pressed "Explain this slide" on. Turning the page never spends a try. */
  asked: { page: number; id: string } | null;
  onWholeFile: () => void;
}) {
  const [mode, setMode] = useState<Mode>('eli5');
  const [ask, setAsk] = useState<{ page: number; mode: Mode; id: string } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const saved = useRef(new Map<string, Reply>());
  const key = `${resourceId}:${page}:${mode}`;
  const wanted = ask?.page === page && ask.mode === mode ? ask.id
    : asked?.page === page && mode === 'eli5' ? asked.id : null;
  const current = result?.key === key ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    const url = `/api/guide/resources/${encodeURIComponent(resourceId)}/explain`;
    const load = async () => {
      let reply = saved.current.get(key)
        ?? await learningRequest(`${url}?scope=slide&page=${page}&mode=${mode}`, { signal: controller.signal }) as Reply;
      if (!reply.content && reply.readable && wanted) {
        reply = await learningRequest(url, {
          method: 'POST', signal: controller.signal,
          body: JSON.stringify({ scope: 'slide', page, mode, requestId: wanted }),
        }) as Reply;
      }
      if (reply.content) saved.current.set(key, reply);
      return reply;
    };
    load()
      .then((reply) => { if (!controller.signal.aborted) setResult({ key, reply }); })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ key, error: error instanceof Error ? error.message : 'Lockie could not explain this one.' });
      });
    return () => controller.abort();
  }, [resourceId, page, mode, key, wanted]);

  const write = (next: Mode) => { setResult(null); setMode(next); setAsk({ page, mode: next, id: crypto.randomUUID() }); };
  const primary = 'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-[15px] font-bold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]';
  const plain = 'inline-flex min-h-11 items-center rounded-xl border border-[var(--line)] px-4 text-sm font-semibold hover:border-[var(--accent)]';

  if (!current) return (
    <div role="status" className="space-y-2.5 py-2">
      <p className="text-[15px] text-[var(--text-2)]">{wanted ? `Reading ${word} ${page} for you…` : 'One second…'}</p>
      {[80, 100, 65].map((width) => <div key={width} className="h-3 rounded bg-[var(--surface-3)] motion-safe:animate-pulse" style={{ width: `${width}%` }} />)}
    </div>
  );
  if (current.error) {
    const locked = /upgrade|credit|subscription/i.test(current.error);
    return (
      <div role="alert" className="space-y-3 text-[15px]">
        <p>{locked ? 'Your free tries are over. LOCKD+ explains every slide, all month.' : current.error}</p>
        {locked ? <Link href="/premium" className={primary}>See LOCKD+</Link>
          : <button type="button" className={plain} onClick={() => write(mode)}>Try again</button>}
      </div>
    );
  }
  const reply = current.reply!;
  if (!reply.readable) return (
    <div className="space-y-3 text-[15px]">
      <p>This {word} is mostly a picture, so there is no text for me to explain. The whole file will still make sense.</p>
      <button type="button" className={plain} onClick={onWholeFile}>Explain the whole file</button>
    </div>
  );
  if (!reply.content) return (
    <div className="space-y-3">
      <button type="button" className={primary} onClick={() => write(mode)}><Sparkles size={17} aria-hidden /> Explain {word} {page}</button>
      {mode === 'exam_answer' && <button type="button" className={plain} onClick={() => setMode('eli5')}>Back to the simple version</button>}
    </div>
  );
  const plan = reply.entitlement;
  const left = plan?.accessSource === 'free_trial' ? `${plan.trialCreditsRemaining ?? 0} free left`
    : plan?.accessSource === 'monthly_free' ? `${plan.monthlyFreeRemaining ?? 0} free left this month` : '';
  return (
    <div className="space-y-4 text-[15px] leading-relaxed">
      <GuideMarkdown content={reply.content} />
      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--line)] pt-4">
        {mode === 'eli5'
          ? <button type="button" className={plain} onClick={() => write('exam_answer')}>Turn it into an exam answer</button>
          : <button type="button" className={plain} onClick={() => setMode('eli5')}>Back to the simple version</button>}
        {left && <span className="text-sm text-[var(--text-2)]">{left}</span>}
      </div>
    </div>
  );
}
