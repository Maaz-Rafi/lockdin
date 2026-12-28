'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { Plus } from 'lucide-react';
import { adminBills, type Bill, type Bills } from '@/components/admin/bills';
import { Prepaid } from '@/components/admin/Prepaid';
import { box, button, field, primary, problem } from '@/components/tutor/admin/api';

const day = (value: string) => new Date(value.length === 10 ? `${value}T00:00:00Z` : value).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: value.length === 10 ? 'UTC' : 'Asia/Kolkata' });
const rupees = (value: number) => `₹${Math.max(0, value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const REPEATS = { once: 'One time', monthly: 'Every month', yearly: 'Every year' } as const;

export default function BillsPage() {
  const [data, setData] = useState<Bills | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    adminBills().then((next) => active && setData(next)).catch((reason) => active && setError(problem(reason)));
    return () => { active = false; };
  }, []);

  const send = async (input: object, done: string) => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      setData(await adminBills(input));
      setNote(done);
      setEditing(null);
      return true;
    } catch (reason) {
      setError(problem(reason));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveBill = async (event: FormEvent<HTMLFormElement>, id?: string) => {
    event.preventDefault();
    const target = event.currentTarget;
    const form = new FormData(target);
    const amount = String(form.get('amount') ?? '').trim();
    const saved = await send({
      action: 'save', ...(id ? { id } : {}), name: form.get('name'), dueOn: form.get('due'), repeats: form.get('repeats'),
      remindDays: Number(form.get('days')), amountInr: amount ? Number(amount) : null,
    }, 'Reminder saved.');
    if (saved && !id) target.reset();
  };

  const billForm = (bill?: Bill) => (
    <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-6" onSubmit={(event) => void saveBill(event, bill?.id)}>
      <label className="grid gap-1 text-sm lg:col-span-2">Name<input className={field} name="name" maxLength={80} required defaultValue={bill?.name} placeholder="Supabase plan" /></label>
      <label className="grid gap-1 text-sm">Amount (₹)<input className={field} name="amount" type="number" min={0} step="0.01" defaultValue={bill?.amountInr ?? ''} placeholder="Optional" /></label>
      <label className="grid gap-1 text-sm">Due on<input className={field} name="due" type="date" required defaultValue={bill?.dueOn ?? ''} /></label>
      <label className="grid gap-1 text-sm">Repeats<select className={field} name="repeats" defaultValue={bill?.repeats ?? 'monthly'}>{Object.entries(REPEATS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Remind me days before<input className={field} name="days" type="number" min={0} max={90} required defaultValue={bill?.remindDays ?? 7} /></label>
      <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-6">
        <button className={primary} disabled={busy}>{bill ? 'Save' : <><Plus size={16} aria-hidden="true" /> Add reminder</>}</button>
        {bill && <button type="button" className={button} onClick={() => setEditing(null)}>Cancel</button>}
      </div>
    </form>
  );

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold">Bills and balances</h1>
        <p className="text-sm text-[var(--text-2)]">When money runs low or a bill is due, a reminder shows on top of every Admin page. Students never see it.</p>
      </header>
      {error && <p role="alert" className="rounded-lg bg-[var(--danger-soft)] p-3 text-sm text-[var(--danger-text)]">{error}</p>}
      <p role="status" className="text-sm text-[var(--success-text)]">{note}</p>
      {!data && !error && <Shimmer label="Loading bills…" kind="cards" />}

      {data && (
        <>
          <section className="grid gap-4 lg:grid-cols-2" aria-label="Prepaid balances">
            {data.bills.filter((bill) => bill.service).map((bill) => <Prepaid key={bill.id} bill={bill} fx={data.fx} busy={busy} send={send} />)}
          </section>

          <section className={`${box} space-y-4`} aria-labelledby="dated">
            <h2 id="dated" className="text-lg font-semibold">Bills with a date</h2>
            <ul className="divide-y divide-[var(--line)]">
              {data.bills.filter((bill) => !bill.service).map((bill) => (
                <li key={bill.id} className="py-3 first:pt-0">
                  {editing === bill.id ? billForm(bill) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-medium">{bill.name}{bill.amountInr ? ` · ${rupees(bill.amountInr)}` : ''}</p>
                        <p className="text-sm text-[var(--text-2)]">{bill.dueOn ? `Due ${day(bill.dueOn)} · ${REPEATS[bill.repeats]} · reminder ${bill.remindDays} days before` : 'No date yet, so there is no reminder. Press Edit and add it.'}</p>
                      </div>
                      <div className="flex gap-2">
                        {bill.dueOn && <button type="button" className={primary} disabled={busy} onClick={() => void send({ action: 'paid', id: bill.id }, bill.repeats === 'once' ? `${bill.name} is paid and off the list.` : `${bill.name} is paid. The next date is set.`)}>Paid</button>}
                        <button type="button" className={button} disabled={busy} onClick={() => setEditing(bill.id)}>Edit</button>
                        <button type="button" className={button} disabled={busy} onClick={() => { if (confirm(`Delete the reminder for ${bill.name}?`)) void send({ action: 'delete', id: bill.id }, 'Reminder deleted.'); }}>Delete</button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {!editing && <div className="border-t border-[var(--line)] pt-4"><h3 className="mb-3 text-sm font-semibold">Add another bill</h3>{billForm()}</div>}
          </section>
        </>
      )}
    </div>
  );
}
