/**
 * The last answer of a request, kept in this tab. A page that was open before shows it at once and
 * refreshes it behind the scenes. A full reload, a login or a logout starts empty.
 */
const kept = new Map<string, { data: unknown; at: number }>();
const going = new Map<string, Promise<unknown>>();

export const peek = <T>(key: string) => (kept.get(key)?.data as T | undefined) ?? null;
export const keep = (key: string, data: unknown) => { kept.set(key, { data, at: Date.now() }); };

/** Asks again only when the last answer is older than `maxAge`. Callers that arrive together share one request. */
export function readKept<T>(key: string, maxAge: number, read: () => Promise<T>): Promise<T> {
  const last = kept.get(key);
  if (last && Date.now() - last.at < maxAge) return Promise.resolve(last.data as T);
  const running = going.get(key) as Promise<T> | undefined;
  if (running) return running;
  const job = read()
    .then((data) => { keep(key, data); return data; })
    .finally(() => going.delete(key));
  going.set(key, job);
  return job;
}
