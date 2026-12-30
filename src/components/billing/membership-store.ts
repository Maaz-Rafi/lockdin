import type { Membership } from '@/lib/billing/types';

export type MembershipState = { trial: Membership['trial']; premium: boolean };

/**
 * What the frame of every page needs to know about the membership. One request serves the badge, the banner
 * and the unlock animation, and moving between pages does not ask again every time. The server still checks
 * the real membership on every protected request.
 */
const KEY = 'lockdin-membership-tier-cache';
const listeners = new Set<() => void>();
let state: MembershipState | null = null;
let read = false;
let askedAt = 0;
let running: Promise<void> | null = null;

export function membershipSnapshot(): MembershipState | null {
  if (!read) {
    read = true;
    try { state = JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); } catch { state = null; }
  }
  return state;
}
export const noMembership = () => null;
export function subscribeMembership(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function refreshMembership(maxAge = 15000): Promise<void> {
  if (Date.now() - askedAt < maxAge) return running ?? Promise.resolve();
  askedAt = Date.now();
  running = fetch('/api/student/membership/state', { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    .then(async (response) => {
      if (!response.ok) return;
      const data = await response.json();
      const next: MembershipState = { trial: data.trial ?? null, premium: Boolean(data.premium) };
      if (JSON.stringify(next) === JSON.stringify(membershipSnapshot())) return;
      state = next;
      try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Private windows may refuse. */ }
      listeners.forEach((listener) => listener());
    })
    .catch(() => { askedAt = 0; })
    .finally(() => { running = null; });
  return running;
}
