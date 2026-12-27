import type { SupabaseClient } from '@supabase/supabase-js';
import { FROM_START, googleReminder, nextDue, reminder, sum } from '@/lib/billing/reminders.mjs';
import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';
import { voiceReady } from '@/lib/tutor/voice';

type Bill = { id: string; name: string; service: 'openai' | 'deepinfra' | null; dueOn: string | null; repeats: string; balanceUsd: number | null };

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const wrong = (message: string) => new LearningError(400, message);
const failed = () => new LearningError(503, 'That could not be saved. Please try again.');

async function list(db: SupabaseClient) {
  const [bills, voice, config] = await Promise.all([
    db.rpc('admin_bill_list'), db.rpc('tutor_voice_usage'),
    db.from('ai_gateway_config').select('settings').eq('singleton', true).maybeSingle(),
  ]);
  if (bills.error) throw new LearningError(503, 'Bills could not be loaded. Run the newest database file in Supabase, then refresh.');
  const rows = (bills.data ?? []) as Bill[];
  const fx = Number(config.data?.settings?.fx) || 90;
  const google = voiceReady('google') && !voice.error ? googleReminder(voice.data, voiceReady('puck')) : null;
  return {
    fx,
    bills: rows.map((bill) => ({ ...bill, ...sum(bill, fx) })),
    alerts: [...rows.map((bill) => reminder(bill)), google]
      .filter((item) => item !== null)
      .sort((a, b) => Number(b.level === 'urgent') - Number(a.level === 'urgent')),
  };
}

const amount = (value: unknown, max: number, message: string) => {
  const n = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(n) || n < 0 || n > max) throw wrong(message);
  return Math.round(n * 100) / 100;
};

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    return json(await list(db));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = await body(request, 4000);
    const table = db.from('admin_bills');
    if (input.id !== undefined && (typeof input.id !== 'string' || !UUID.test(input.id))) throw wrong('That bill was not found.');
    const id = input.id as string | undefined;
    if (input.action !== 'save' && !id) throw wrong('That bill was not found.');
    let result: { error: unknown; data?: unknown[] | null };
    switch (input.action) {
      case 'balance':
        // "start": all the money ever put in, less all AI use. Otherwise it is what the company shows now, less AI use from now on.
        result = await table.update({
          balance_usd: amount(input.balanceUsd, 100000, 'Type the money in dollars, for example 5.'),
          balance_at: input.from === 'start' ? FROM_START : new Date().toISOString(),
          warn_inr: amount(input.warnInr, 1000000, 'Type a rupee amount for the early warning, for example 200.'),
        }).eq('id', id!).not('service', 'is', null).select('id');
        break;
      case 'topup': {
        const added = amount(input.addUsd, 100000, 'Type the money you added in dollars, for example 5.');
        if (!added) throw wrong('Type the money you added in dollars, for example 5.');
        const bill = (await list(db)).bills.find((item) => item.id === id && item.service && item.balanceUsd !== null);
        if (!bill) throw wrong('Set the money you have put in first.');
        // Matching the old amount means two people adding at once cannot lose one of the two.
        result = await table.update({ balance_usd: Math.round((Number(bill.balanceUsd) + added) * 100) / 100 })
          .eq('id', id!).eq('balance_usd', bill.balanceUsd!).select('id');
        break;
      }
      case 'save': {
        const name = String(input.name ?? '').replace(/\s+/g, ' ').trim();
        if (!name || name.length > 80) throw wrong('Give the bill a name of up to 80 letters.');
        const due = String(input.dueOn ?? '');
        const date = new Date(`${due}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== due) throw wrong('Pick the date it is due.');
        if (!['once', 'monthly', 'yearly'].includes(String(input.repeats))) throw wrong('Pick how often it repeats.');
        const days = Number(input.remindDays);
        if (!Number.isInteger(days) || days < 0 || days > 90) throw wrong('Remind between 0 and 90 days before.');
        const row = {
          name, due_on: due, repeats: String(input.repeats), remind_days: days,
          amount_inr: input.amountInr == null ? null : amount(input.amountInr, 10000000, 'Type the amount in rupees, or leave it empty.'),
        };
        result = id
          ? await table.update(row).eq('id', id).is('service', null).select('id')
          : await table.insert(row).select('id');
        break;
      }
      case 'paid': {
        const bill = (await list(db)).bills.find((item) => item.id === id && !item.service && item.dueOn);
        if (!bill) throw wrong('That bill was not found.');
        const next = nextDue(bill.dueOn!, bill.repeats);
        // Matching the old date means a double tap cannot skip a month.
        result = next
          ? await table.update({ due_on: next }).eq('id', id!).eq('due_on', bill.dueOn!).select('id')
          : await table.delete().eq('id', id!).is('service', null).select('id');
        break;
      }
      case 'delete':
        result = await table.delete().eq('id', id!).is('service', null).select('id');
        break;
      default:
        throw wrong('Unknown action.');
    }
    if (result.error) throw failed();
    if (!result.data?.length) throw wrong('That bill was not found. Refresh the page.');
    await audit(db, actor, `bill_${input.action}`, 'admin_bill', id ?? String((result.data[0] as { id: string }).id));
    return json(await list(db));
  } catch (error) {
    return failure(error);
  }
}
