/** Plan and payment answers Lockie gives without using any AI, so they are always right and always free. */
const HELP = [
  { label: 'I paid but it is still locked', test: /\b(paid|payment|money|amount|debited|deducted)\b.*\b(lock|locked|stuck|not work|nothing|pending|fail|failed|missing|deducted|debited|not showing)|\bstill locked\b/i,
    answer: 'Breathe, your money is not gone 😮‍💨\n\n1. Open **My payments**.\n2. Tap **Check my payment**. That unlocks LOCKD+ if the money reached us.\n3. Still locked? Tap **Tell the team** and a human will sort it.\n\n**Do not pay twice.**',
    actions: [['My payments', '/my-subscription#payments'], ['Tell the team', '/feedback']] },
  { label: 'Does LOCKD+ renew by itself?', test: /\b(renew|auto.?pay|auto.?debit|cancel|recurring)\b/i,
    answer: 'Nope. You pay once and it just ends on its date. No auto-pay, nothing to cancel, no surprise bill 🫡\n\nIf you add more time early, it starts after your current days, so you lose nothing.',
    actions: [['See my plan', '/my-subscription']] },
  { label: 'What happens when it ends?', test: /\b(plan|pass|lockd\+|premium|subscription|membership|it)\b.*\b(ends?|expires?|expiry|days left|over)\b/i,
    answer: 'You go back to Free. Your notes, XP and progress all stay, promise 🤝\n\nYour end date and the days left are on your pass.',
    actions: [['See my plan', '/my-subscription']] },
  { label: 'I want to talk to a human', test: /\b(refund|human|real person|support team|contact (the )?(admin|team|support))\b/i,
    answer: 'Fair, I am not offended 💀\n\nSend the team a report, pick **Premium or Subscription Problem**, and the reply lands in your notifications.',
    actions: [['Tell the team', '/feedback']] },
];

const onPlanPage = (path) => /^\/(premium|my-subscription)(\/|$|\?)/.test(path || '');

/** The questions Lockie offers on the plan pages. */
export const planChips = (path) => (onPlanPage(path) ? HELP.map(({ label }) => ({ label, prompt: label })) : []);

/** The answer to a plan question, or null when it is about something else. Away from the plan pages it must clearly be about the plan. */
export function planHelp(message, path) {
  const found = HELP.find((item) => item.label === message) ?? HELP.find((item) => item.test.test(message));
  if (!found) return null;
  if (found.label !== message && !onPlanPage(path) && !/lockd\s?\+|\bmy (premium|subscription|membership)\b|\bpremium (is )?(still )?(locked|not)\b/i.test(message)) return null;
  return { answer: found.answer, actions: found.actions.map(([label, href]) => ({ type: 'navigate', label, href })) };
}
