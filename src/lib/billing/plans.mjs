/** Pure helpers for the plans page. */

const DAY = 86_400_000;

/** What a free student gets of a LOCKD+ tool, from the gate the admin set. */
export function freeTries(gate) {
  if (!gate || gate.enabled === false) return 'Off';
  if (gate.tier === 'free') return 'Free';
  const monthly = Number(gate.monthly_free_limit ?? 0);
  if (monthly > 0) return `${monthly} a month`;
  const tries = Number(gate.free_trial_credits ?? 0);
  return tries > 0 ? `${tries} ${tries === 1 ? 'try' : 'tries'}` : 'No';
}

/** Guide Home is counted in chapters: one free session teaches one chapter. */
export function freeSessions(gate) {
  if (!gate || gate.enabled === false || gate.tier === 'free') return freeTries(gate);
  const monthly = Number(gate.monthly_free_limit ?? 0);
  const count = monthly || Number(gate.free_trial_credits ?? 0);
  return count ? `${count} ${count === 1 ? 'chapter' : 'chapters'}${monthly ? ' a month' : ''}` : 'No';
}

/** What a member gets of the same tool. */
export function memberUse(gate, all = 'All month') {
  if (!gate || gate.enabled === false) return 'Off';
  return typeof gate.daily_limit === 'number' ? `${gate.daily_limit} a day` : all;
}

export const monthsText = (months) => `${months} ${months === 1 ? 'month' : 'months'}`;

/** Each plan with its price per month and what it saves against paying monthly. */
export function planChoices(offers) {
  const monthly = offers.find((offer) => offer.months === 1)?.amount;
  return offers.map((offer) => {
    const amount = offer.quote.amount;
    const usual = Math.max(offer.quote.listed, monthly ? monthly * offer.months : 0);
    return {
      ...offer,
      label: offers.filter((other) => other.months === offer.months).length > 1 ? offer.name : monthsText(offer.months),
      perMonth: Math.round(amount / offer.months / 100) * 100,
      saving: Math.max(0, usual - amount),
    };
  });
}

/** The plan that is picked first: the cheapest per month. */
export const bestPlan = (offers) =>
  [...offers].sort((a, b) => a.quote.amount / a.months - b.quote.amount / b.months)[0] ?? null;

/** The number of the day in Indian time, so a new day starts at midnight in Bengaluru and not at the hour somebody paid. */
const dayOf = (time) => Math.floor((time + 330 * 60_000) / DAY);

/** One dot per day for a short pass, one per week for a long one. Used ones are hollow. */
export function passDots(from, until, now) {
  const total = Math.max(1, dayOf(until) - dayOf(from));
  const step = total <= 31 ? 1 : 7;
  const dots = Math.min(60, Math.ceil(total / step));
  const used = Math.floor(Math.max(0, dayOf(now) - dayOf(from)) / step);
  return Array.from({ length: dots }, (_, i) => i >= Math.min(used, dots - 1));
}

/** Midnights left until the last day. It goes down by one every day and is 0 on the last day itself. */
export const daysLeft = (until, now) => Math.max(0, dayOf(until) - dayOf(now));

/** Milliseconds until the next day starts in India. */
export const untilTomorrow = (now) => (dayOf(now) + 1) * DAY - 330 * 60_000 - now;

/** The same day some months later, or the last day of that month. */
export function monthsLater(now, months) {
  const date = new Date(now);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + months);
  if (date.getUTCDate() !== day) date.setUTCDate(0);
  return date.toISOString();
}
