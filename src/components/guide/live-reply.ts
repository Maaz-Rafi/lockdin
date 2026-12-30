import { readEvents } from '@/lib/learning/sse.mjs';

type LiveEvent =
  | { type: 'status' }
  | { type: 'draft'; at: number; text: string }
  | { type: 'done'; data: unknown }
  | { type: 'error'; error?: string };

/**
 * Sends one step to Lockie. `onDraft` gets his words while he is still writing them, and the promise
 * gives the finished answer. Works the same when the server answers with plain JSON.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function askLockie(url: string, input: object, problem: string, onDraft: (text: string) => void): Promise<any> {
  const lost = new Error('Your internet blinked. Give it a second and try again.');
  const quiet = new AbortController();
  const wait = () => setTimeout(() => quiet.abort(), 45000);
  let timer = wait();
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(input),
      signal: quiet.signal,
    }).catch(() => { throw lost; });
    if (!response.headers.get('content-type')?.includes('text/event-stream')) {
      const data = await response.json().catch(() => null);
      if (!response.ok || !data) throw new Error(data?.error || problem);
      return data;
    }
    let draft = '';
    let failed = '';
    try {
      for await (const event of readEvents(response.body, quiet.signal) as AsyncIterable<LiveEvent>) {
        clearTimeout(timer);
        timer = wait();
        if (event.type === 'done') return event.data;
        if (event.type === 'error') failed = event.error || problem;
        if (event.type === 'draft') onDraft(draft = draft.slice(0, event.at) + event.text);
      }
    } catch {
      throw lost;
    }
    throw new Error(failed || problem);
  } finally {
    clearTimeout(timer);
  }
}
