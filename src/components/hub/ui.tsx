'use client';
import type { ReactNode } from 'react';

const actionBase =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold leading-none whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50';

export const button = `${actionBase} border-[var(--line-strong)] bg-[var(--surface-2)] text-[var(--text)] hover:border-[var(--accent)] hover:bg-[var(--surface-3)]`;
export const primary = `${actionBase} border-transparent bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]`;
export const field =
  'w-full min-w-0 min-h-11 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-base sm:text-sm text-[var(--text)] placeholder:text-[var(--text-3)] focus:border-[var(--accent)] focus:outline-none';
export const card = 'rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5';

export const Label = ({ text, children }: { text: string; children: ReactNode }) => (
  <label className="grid gap-1.5 text-xs font-medium text-[var(--text-2)]">
    <span>{text}</span>
    {children}
  </label>
);

export const asText = (form: FormData, key: string) => String(form.get(key) ?? '');

export class HubError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function hubFetch<T>(url: string, input?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    cache: 'no-store',
    signal,
    ...(input ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) } : {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new HubError(data?.error || "That didn't load. Try again?", response.status);
  return data;
}
