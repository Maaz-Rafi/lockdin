const running = new Map<string, Promise<unknown>>();
/**
 * A page sends many requests at the same moment. Those that arrive while the same question is already on its way
 * share that one answer. Nothing is kept once it is there, so every later request asks again.
 */
export function sharedRead<T>(key: string, read: () => Promise<T>): Promise<T> {
  const waiting = running.get(key) as Promise<T> | undefined;
  if (waiting) return waiting;
  const job = read().finally(() => running.delete(key));
  running.set(key, job);
  return job;
}
