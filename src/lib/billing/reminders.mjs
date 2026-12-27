// What Admin is told about each bill, and when. Kept free of the database so it can be tested on its own.

export const URGENT_INR = 10;
const DAY = 86_400_000;

/** @param {Date} [now] */
export const indiaToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
const rupees = (value) => `₹${Math.max(0, value).toFixed(value < 100 ? 2 : 0)}`;
const readable = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** "Count everything": before the first AI call the site ever made. */
export const FROM_START = '2026-01-01T00:00:00.000Z';

/**
 * Money put in, less what the AI used, is what is left.
 * @param {any} bill one row of admin_bill_list() @param {number} fx rupees in a dollar
 */
export function sum(bill, fx) {
  if (!bill.service || bill.balanceUsd == null || bill.leftInr == null) return { putInInr: null, usedInr: null, fromStart: false };
  const putInInr = Math.round(Number(bill.balanceUsd) * fx * 100) / 100;
  return {
    putInInr,
    usedInr: Math.max(0, Math.round((putInInr - Number(bill.leftInr)) * 100) / 100),
    fromStart: Date.parse(bill.balanceAt) === Date.parse(FROM_START),
  };
}

/**
 * @param {any} bill one row of admin_bill_list()
 * @param {string} [today] YYYY-MM-DD in India
 * @returns {{ level: 'urgent' | 'soon', text: string } | null}
 */
export function reminder(bill, today = indiaToday()) {
  if (bill.service) {
    if (bill.refused) return { level: 'urgent', text: `${bill.name} is refusing requests. Its credit has probably run out, so top it up now.` };
    if (bill.balanceUsd == null || bill.leftInr == null) return null;
    const left = Number(bill.leftInr);
    if (left <= URGENT_INR) return { level: 'urgent', text: `${bill.name} has only about ${rupees(left)} left. Top it up now, or it stops working.` };
    const perDay = Number(bill.perDayInr) || 0;
    const days = perDay > 0 ? Math.floor(left / perDay) : null;
    if (left <= Number(bill.warnInr) || (days !== null && days < 3))
      return { level: 'soon', text: `${bill.name} has about ${rupees(left)} left${days !== null && days < 60 ? `, enough for ${days < 1 ? 'less than a day' : `about ${days} more ${days === 1 ? 'day' : 'days'}`} at this week’s speed` : ''}. Top it up soon.` };
    return null;
  }
  if (!bill.dueOn) return null;
  const days = Math.round((Date.parse(`${bill.dueOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
  const amount = bill.amountInr ? ` (${rupees(Number(bill.amountInr))})` : '';
  if (days < 0) return { level: 'urgent', text: `${bill.name}${amount} was due on ${readable(bill.dueOn)}. Pay it, then press Paid.` };
  if (days <= Number(bill.remindDays))
    return { level: days <= 2 ? 'urgent' : 'soon', text: `${bill.name}${amount} is due ${days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days, on ${readable(bill.dueOn)}`}.` };
  return null;
}

/**
 * The next due date after paying. 31 January + 1 month is the last day of February.
 * @param {string} dueOn @param {string} repeats
 */
export function nextDue(dueOn, repeats) {
  if (repeats !== 'monthly' && repeats !== 'yearly') return null;
  const [year, month, day] = dueOn.split('-').map(Number);
  const at = month - 1 + (repeats === 'monthly' ? 1 : 12);
  const last = new Date(Date.UTC(year, at + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, at, Math.min(day, last))).toISOString().slice(0, 10);
}

/**
 * Google's voice is free up to a limit, so it is a reminder and not a bill.
 * @param {{ chapterChars: number, doubtChars: number, limit: number } | null} usage @param {boolean} hasBackup
 * @returns {{ level: 'urgent' | 'soon', text: string } | null}
 */
export function googleReminder(usage, hasBackup) {
  if (!usage?.limit) return null;
  const percent = Math.min(100, Math.floor(((usage.chapterChars + usage.doubtChars) / usage.limit) * 100));
  if (percent < 70) return null;
  if (hasBackup) return { level: 'soon', text: `Google’s free voice is ${percent}% used this month. DeepInfra takes over after that, so keep some credit there.` };
  return { level: percent >= 95 ? 'urgent' : 'soon', text: `Google’s free voice is ${percent}% used this month, and DeepInfra is not set up. After that, new lines have captions only.` };
}
