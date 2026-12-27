export type Bill = {
  id: string; name: string; service: 'openai' | 'deepinfra' | null;
  balanceUsd: number | null; balanceAt: string | null; warnInr: number; leftInr: number | null; perDayInr: number;
  putInInr: number | null; usedInr: number | null; fromStart: boolean;
  amountInr: number | null; dueOn: string | null; repeats: 'once' | 'monthly' | 'yearly'; remindDays: number;
};
export type Alert = { level: 'urgent' | 'soon'; text: string };
export type Bills = { fx: number; bills: Bill[]; alerts: Alert[] };

/** Tells the reminder bar on the page to use the newest list. */
export const BILLS_EVENT = 'lockdin-bills';

export async function adminBills(input?: object): Promise<Bills> {
  const response = await fetch('/api/admin/bills', {
    cache: 'no-store',
    ...(input ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) } : {}),
  }).catch(() => { throw new Error('The connection dropped. Please try again.'); });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'That did not work. Please try again.');
  window.dispatchEvent(new CustomEvent(BILLS_EVENT, { detail: data.alerts }));
  return data;
}
