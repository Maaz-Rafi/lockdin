'use client';

import type { ReactNode } from 'react';

export const controlClass = 'min-h-11 min-w-0 max-w-full rounded-lg border border-[var(--line-strong)] bg-[var(--bg)] px-3 py-2 text-base text-[var(--text)] sm:text-sm outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60';
export const buttonClass = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--line-strong)] px-3 py-2 text-sm font-semibold hover:border-[var(--accent)] hover:bg-[var(--surface-3)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] disabled:opacity-60';
export const primaryClass = buttonClass + ' border-transparent bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]';
export const panelClass = 'min-w-0 space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-6';

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid min-w-0 gap-1.5 text-sm font-medium">{label}{children}</label>;
}

export async function requestData<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...init });
  const result = await response.json().catch(() => null);
  if (!response.ok || result === null) throw new Error(result?.error || 'The request could not be completed. Try again.');
  return result as T;
}

export function jsonRequest(method: string, data: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
}

export function displayDate(value: string) {
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
  }).format(new Date(value));
}

export function ErrorMessage({ text }: { text: string }) {
  return text ? <p role="alert" className="text-sm text-[var(--danger-text)]">{text}</p> : null;
}
