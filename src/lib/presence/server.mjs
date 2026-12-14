import { createHmac } from 'node:crypto';

export function deriveOpaquePresenceKey(userId, secret) {
  const keySecret = String(secret || '').trim();
  if (!keySecret) {
    throw new Error('Presence key derivation requires a server secret.');
  }
  return createHmac('sha256', keySecret)
    .update(`lockdin:presence:v1:${String(userId)}`)
    .digest('hex')
    .slice(0, 32);
}
