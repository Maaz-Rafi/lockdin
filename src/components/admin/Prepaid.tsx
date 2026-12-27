'use client';

import { useState, type FormEvent } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import { box, button, field, primary } from '@/components/tutor/admin/api';
import type { Bill } from './bills';

const PAGES = {
  openai: ['https://platform.openai.com/settings/organization/billing/overview', 'Runs lesson writing, pictures and most student AI.'],
  deepinfra: ['https://deepinfra.com/dash/billing', 'Runs Lockie’s backup voice when Google’s free limit is used up.'],
} as const;
const day = (value: string) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const rupees = (value: number) => `₹${Math.max(0, value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const URGENT = 10;

/** One prepaid AI company: money put in, less what the AI used, is what is left. */
export function Prepaid({ bill, fx, busy, send }: { bill: Bill; fx: number; busy: boolean; send: (input: object, done: string) => Promise<boolean> }) {
  const [open, setOpen] = useState<'add' | 'set' | null>(null);
  const [from, setFrom] = useState<'start' | 'now'>('start');
  const [typed, setTyped] = useState('');
  const [url, about] = PAGES[bill.service!];
  const known = bill.leftInr !== null && bill.putInInr !== null && bill.usedInr !== null;
  const left = bill.leftInr ?? 0;
  const form = known ? open : 'set';
  const low = known && left <= URGENT;
  const share = known && bill.putInInr! > 0 ? Math.min(100, Math.max(0, (left / bill.putInInr!) * 100)) : 0;
  const days = known && bill.perDayInr > 0 && left > 0 ? Math.floor(left / bill.perDayInr) : null;

  const show = (next: 'add' | 'set') => { setTyped(''); setOpen(open === next ? null : next); };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const warn = new FormData(event.currentTarget).get('warn');
    const saved = await (form === 'add'
      ? send({ action: 'topup', id: bill.id, addUsd: Number(typed) }, `$${typed} added to ${bill.name}.`)
      : send({ action: 'balance', id: bill.id, balanceUsd: Number(typed), from, warnInr: Number(warn) }, `${bill.name} balance saved.`));
    if (saved) { setTyped(''); setOpen(null); }
  };

  return (
    <article className={`${box} space-y-4`}>
      <div className="flex items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold">{bill.name}</h2><p className="text-sm text-[var(--text-2)]">{about}</p></div>
        <a href={url} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-[var(--accent-text)] underline">Top up <ExternalLink size={14} aria-hidden="true" /></a>
      </div>

      {known && (
        <>
          <div>
            <p className={`text-3xl font-bold tabular-nums ${low ? 'text-[var(--danger-text)]' : ''}`}>{rupees(left)} left</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-3)]" aria-hidden="true">
              <div className={`h-full rounded-full ${low ? 'bg-[var(--danger)]' : 'bg-[var(--accent)]'}`} style={{ width: `${share}%` }} />
            </div>
          </div>
          <dl className="space-y-1.5 text-sm tabular-nums">
            <div className="flex justify-between gap-3"><dt>{bill.fromStart ? 'Money you put in' : `Balance on ${day(bill.balanceAt!)}, plus top-ups`} (${Number(bill.balanceUsd).toFixed(2)})</dt><dd>{rupees(bill.putInInr!)}</dd></div>
            <div className="flex justify-between gap-3"><dt>AI usage {bill.fromStart ? 'so far' : 'since then'}</dt><dd>− {rupees(bill.usedInr!)}</dd></div>
            <div className="flex justify-between gap-3 border-t border-[var(--line)] pt-1.5 font-semibold"><dt>Left</dt><dd>{rupees(left)}</dd></div>
          </dl>
          <p className="text-sm text-[var(--text-2)]">
            {bill.perDayInr > 0 && `Using about ${rupees(bill.perDayInr)} a day this week${days !== null && days < 365 ? `, so this lasts ${days < 1 ? 'less than a day' : `about ${days} ${days === 1 ? 'day' : 'days'}`}` : ''}. `}
            Early reminder at {rupees(bill.warnInr)}, red reminder at ₹{URGENT}.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={open === 'add' ? button : primary} aria-expanded={open === 'add'} onClick={() => show('add')}><Plus size={16} aria-hidden="true" /> I added money</button>
            <button type="button" className={button} aria-expanded={open === 'set'} onClick={() => show('set')}>Fix the number</button>
          </div>
        </>
      )}

      {form && (
        <form className="space-y-3 rounded-xl bg-[var(--bg)] p-3" onSubmit={(event) => void submit(event)}>
          {form === 'set' && (
            <fieldset className="space-y-2 text-sm">
              <legend className="mb-1 font-medium">What do you want to type?</legend>
              {([['start', `All the money I ever put into ${bill.name}`, 'The site takes off all the AI usage it has recorded.'],
                ['now', `What ${bill.name} shows as left right now`, 'The most exact. The site takes off what it uses from now on.']] as const).map(([value, label, hint]) => (
                <label key={value} className="flex cursor-pointer items-start gap-2">
                  <input type="radio" name="from" className="mt-1 accent-[var(--accent)]" checked={from === value} onChange={() => setFrom(value)} />
                  <span>{label}<span className="block text-[var(--text-2)]">{hint}</span></span>
                </label>
              ))}
            </fieldset>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid min-w-36 flex-1 gap-1 text-sm">{form === 'add' ? 'Money added now ($)' : 'Amount ($)'}
              <input className={field} type="number" min={form === 'add' ? 0.01 : 0} step="0.01" required placeholder="5.00" value={typed} onChange={(event) => setTyped(event.target.value)} />
            </label>
            {form === 'set' && <label className="grid min-w-36 flex-1 gap-1 text-sm">Early reminder at (₹)<input className={field} name="warn" type="number" min={0} step="1" required defaultValue={bill.warnInr} /></label>}
            <button className={primary} disabled={busy}>{form === 'add' ? 'Add' : 'Save'}</button>
          </div>
          <p className="text-sm text-[var(--text-2)]">{Number(typed) > 0 ? `That is about ${rupees(Number(typed) * fx)}. ` : ''}Type the credit you got, without tax.</p>
        </form>
      )}
    </article>
  );
}
