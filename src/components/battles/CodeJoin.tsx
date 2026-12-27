'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { CodeTicket, Trouble, arena } from '@/components/arena/FightNight';
import { hubFetch } from '@/components/hub/ui';

const DUEL_API = '/api/student/battles';
const GROUP_API = '/api/student/group-battles';
const message = (error: unknown) => (error instanceof Error ? error.message : 'Could not join. Try again.');

/** One box for both kinds of codes: 6 letters open a group room, 5 letters ask a 1v1 host for the seat. */
export function CodeJoin({ paid, title, invite }: { paid?: boolean; title?: string; invite?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    let timer: number;
    const check = async () => {
      try {
        const result = await hubFetch<{ id: string; status: string }>(DUEL_API, { action: 'seat-status', room: pending }, controller.signal);
        if (controller.signal.aborted) return;
        if (result.status === 'joined') { router.push('/arena/' + result.id); return; }
        if (result.status !== 'pending') {
          setPending(null);
          setProblem(result.status === 'declined' ? 'The host said no this time.' : 'This room is no longer open.');
          return;
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof Error && 'status' in error && [401, 403, 404].includes(Number(error.status))) {
          setPending(null);
          setProblem(error.message);
          return;
        }
      }
      timer = window.setTimeout(check, 2500);
    };
    timer = window.setTimeout(check, 1000);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [pending, router]);

  const joinDuel = useCallback(async (input: Record<string, unknown>) => {
    const result = await hubFetch<{ id: string; status: string }>(DUEL_API, input);
    if (result.status === 'pending') setPending(result.id);
    else if (result.status === 'declined' || result.status === 'closed') setProblem('This room is not taking your request any more.');
    else router.push('/arena/' + result.id);
  }, [router]);

  const run = async (join: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setProblem('');
    try { await join(); } catch (error) { setProblem(message(error)); } finally { setBusy(false); }
  };

  const enter = (code: string) => run(async () => {
    if (code.length === 6) {
      const room = await hubFetch<{ id: string }>(GROUP_API, { action: 'join', code });
      router.push('/arena/group/' + room.id);
    } else if (paid === false) {
      setProblem('That is a 1v1 code, and 1v1 battles need LOCKD+. Group codes have 6 characters and are free to join.');
    } else {
      await joinDuel({ action: 'request-seat', code });
    }
  });

  return (
    <div className={arena.stack}>
      <CodeTicket
        title={pending ? 'Asked the host' : invite ? 'You have been called out' : title}
        note={pending || invite ? undefined : 'One box for 1v1 and group codes. Joining a group room is free.'}
        busy={busy}
        onCode={(code) => void enter(code)}
      >
        {pending ? (
          <div className={arena.ready}>
            <p role="status" className="flex items-center gap-2"><Loader2 size={18} className="animate-spin" aria-hidden="true" /> Waiting for them to let you in.</p>
            <button type="button" className={arena.quiet} onClick={() => setPending(null)}>Use another code</button>
          </div>
        ) : invite ? (
          <div className={arena.ready}>
            <button type="button" className={arena.enter} style={{ minHeight: 60 }} disabled={busy} onClick={() => void run(() => joinDuel({ action: 'join', invite }))}>
              {busy ? 'Joining' : 'Take the fight'}
            </button>
          </div>
        ) : undefined}
      </CodeTicket>
      <Trouble text={problem} />
    </div>
  );
}
