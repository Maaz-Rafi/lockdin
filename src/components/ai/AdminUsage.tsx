'use client';

import { useEffect, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { usageLines } from './admin-usage.mjs';

type Usage = {
  month: string;
  work: Array<Record<string, string | number>>;
  students: { calls: number; inr: number };
  months: Array<{ month: string; calls: number; inr: number }>;
  google: number;
  earlier: { calls: number; inr: number };
};
type Line = ReturnType<typeof usageLines>['total'];

const box = 'min-w-0 space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4';
const whole = (value: number) => Math.round(value).toLocaleString('en-IN');
const rupees = (value: number) => `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const thisMonth = () => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date()).slice(0, 7);
const monthName = (month: string) => new Date(`${month}-15T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function Lines({ title, first, lines }: { title: string; first: string; lines: Line[] }) {
  return (
    <section className={box}>
      <h2 className="font-semibold">{title}</h2>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead><tr>{[first, 'Calls', 'Tokens read', 'Tokens written', 'Other', 'Cost'].map((name, i) => (
            <th key={name} scope="col" className={`whitespace-nowrap border-b border-[var(--line)] p-2 font-medium ${i ? 'text-right' : ''}`}>{name}</th>
          ))}</tr></thead>
          <tbody>{lines.map((line) => (
            <tr key={line.name} className="border-b border-[var(--line)] last:border-0">
              <th scope="row" className="min-w-44 p-2 font-normal">{line.name}</th>
              <td className="p-2 text-right tabular-nums">{whole(line.calls)}</td>
              <td className="p-2 text-right tabular-nums">{whole(line.input)}</td>
              <td className="p-2 text-right tabular-nums">{whole(line.output)}</td>
              <td className="whitespace-nowrap p-2 text-right tabular-nums">{[line.searches && `${whole(line.searches)} ${line.searches === 1 ? 'search' : 'searches'}`, line.letters && `${whole(line.letters)} letters`].filter(Boolean).join(', ') || '–'}</td>
              <td className="whitespace-nowrap p-2 text-right font-medium tabular-nums">{rupees(line.inr)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

/** What Admin's own work cost each month: every OpenAI call and Lockie's voice. Gemini is free and left out. */
export function AdminUsage() {
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<Usage | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/ai-management/usage?month=${month}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const next = await response.json();
        if (!response.ok) throw new Error(next.error || 'Admin usage could not load.');
        setData(next);
        setError('');
      })
      .catch((reason) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Admin usage could not load.'); });
    return () => controller.abort();
  }, [month]);

  const lines = data ? usageLines(data.work) : null;
  return (
    <div className="space-y-4">
      <section className={box}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-xl">
            <h2 className="font-semibold">What Admin used</h2>
            <p className="text-sm text-[var(--text-2)]">Lessons, voice, Explain the PPT and questions you made for everybody. Student use is counted apart. Gemini is left out because its key is free.</p>
          </div>
          <label className="grid gap-1 text-sm">Month
            <input type="month" className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2 text-sm" value={month} max={thisMonth()} onChange={(event) => { if (event.target.value) setMonth(event.target.value); }} />
          </label>
        </div>
        {error && <p role="alert" className="rounded-lg bg-[var(--danger-soft)] p-3 text-sm text-[var(--danger-text)]">{error}</p>}
        {!data && !error && <Shimmer label="Loading AI usage…" />}
        {data && lines && (
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['Money spent', rupees(lines.total.inr)], ['AI calls', whole(lines.total.calls)],
              ['Tokens read', whole(lines.total.input)], ['Tokens written', whole(lines.total.output)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-[var(--bg)] p-3"><dt className="text-xs text-[var(--text-2)]">{label}</dt><dd className="text-xl font-semibold tabular-nums">{value}</dd></div>
            ))}
          </dl>
        )}
        {data && data.earlier.calls > 0 && (
          <p className="rounded-lg bg-[var(--accent-soft)] p-3 text-sm">
            Not in the numbers above: {data.earlier.calls} Explain the PPT {data.earlier.calls === 1 ? 'text' : 'texts'} made this month before this page started counting. Judging by length, that cost at least {rupees(data.earlier.inr)}.
          </p>
        )}
      </section>
      {data && lines && (
        <>
          {lines.work.length ? (
            <>
              <Lines title="By type of work" first="Work" lines={lines.work} />
              <Lines title="By AI service" first="Service" lines={lines.services} />
            </>
          ) : <p className={`${box} text-sm`}>Nothing was used in {monthName(data.month)}.</p>}
          <section className={box}>
            <h2 className="font-semibold">Month by month</h2>
            <table className="w-full max-w-md border-collapse text-left text-sm">
              <tbody>{data.months.map((row) => (
                <tr key={row.month} className="border-b border-[var(--line)] last:border-0">
                  <th scope="row" className="p-2 font-normal">{monthName(row.month)}</th>
                  <td className="p-2 text-right tabular-nums">{whole(row.calls)} calls</td>
                  <td className="p-2 text-right font-medium tabular-nums">{rupees(row.inr)}</td>
                </tr>
              ))}</tbody>
            </table>
          </section>
          <section className={`${box} text-sm`}>
            <h2 className="font-semibold">Check it against your bills</h2>
            <p>Admin {rupees(lines.total.inr)} + students {rupees(data.students.inr)} = <b>{rupees(lines.total.inr + data.students.inr)}</b> for {monthName(data.month)}, before tax. Compare it with <a className="underline" href="https://platform.openai.com/usage" target="_blank" rel="noopener noreferrer">OpenAI’s usage page</a> and DeepInfra’s billing page.</p>
            <p className="text-[var(--text-2)]">
              Token counts come from the AI companies’ own replies. Rupees use the prices and the dollar rate saved in AI Management.
              {lines.guessed > 0 && ` ${lines.guessed} ${lines.guessed === 1 ? 'call was' : 'calls were'} cut off before the company sent the numbers, so ${lines.guessed === 1 ? 'it is' : 'they are'} counted at the highest possible cost.`}
              {data.google > 0 && ` Google’s voice spoke ${whole(data.google)} letters this month for ₹0, inside its free limit.`}
            </p>
          </section>
        </>
      )}
    </div>
  );
}
