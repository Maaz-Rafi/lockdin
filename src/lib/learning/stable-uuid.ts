import { createHash } from 'node:crypto';

/** XP rows are keyed by a UUID, so derive a stable one from any text key. */
export function stableUuid(value: string) {
  const h = createHash('sha256').update(value).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
