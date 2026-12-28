import 'server-only';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { envValue } from '@/lib/tutor/google-key.mjs';
import { mailProblem, mailStory } from './mail-text.mjs';

/** The Brevo key is kept like the Google voice key: pasted in Admin, in a file only the server can read, never in the database. */
const NAME = 'BREVO_API_KEY';
const PASTED = '.env.brevo';
const API = process.env.BREVO_API_URL || 'https://api.brevo.com/v3';
const file = (name: string) => path.join(/* turbopackIgnore: true */ process.cwd(), name);
const inFile = (name: string) => {
  try {
    return envValue(readFileSync(file(name), 'utf8'), NAME);
  } catch {
    return '';
  }
};
const shared = globalThis as typeof globalThis & { lockieMailKey?: { key: string; until: number }; lockiePastedMailKey?: string };

function mailKey() {
  if (shared.lockieMailKey && shared.lockieMailKey.until > Date.now()) return shared.lockieMailKey.key;
  const key = shared.lockiePastedMailKey || inFile(PASTED) || inFile('.env.local') || process.env[NAME] || '';
  shared.lockieMailKey = { key, until: Date.now() + 5000 };
  return key;
}
export const mailReady = () => Boolean(mailKey());

type Answer = { ok: boolean; status: number; note: string; data: Record<string, unknown> };
async function brevo(route: string, key: string, input?: object): Promise<Answer> {
  try {
    const response = await fetch(API + route, {
      method: input ? 'POST' : 'GET',
      headers: { 'api-key': key, accept: 'application/json', 'content-type': 'application/json' },
      body: input ? JSON.stringify(input) : undefined,
      cache: 'no-store', signal: AbortSignal.timeout(12000),
    });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, note: response.ok ? '' : mailProblem(response.status, data), data };
  } catch {
    return { ok: false, status: 0, note: mailProblem(0, null), data: {} };
  }
}

export async function sendMail(from: string, to: { email: string; name: string }, mail: { subject: string; html: string; text: string }) {
  const key = mailKey();
  if (!key) return { ok: false, note: 'There is no Brevo key yet.' };
  const answer = await brevo('/smtp/email', key, {
    sender: { name: 'LOCKD.IN', email: from }, to: [{ email: to.email, name: to.name.slice(0, 70) }],
    subject: mail.subject, htmlContent: mail.html, textContent: mail.text, tags: ['login'],
  });
  if (answer.status === 403) {
    // Brevo's account answer says if sending is switched on, which tells a new account from a wrong key.
    const account = await brevo('/account', key);
    const relay = account.data.relay as { enabled?: unknown } | undefined;
    if (typeof relay?.enabled === 'boolean') answer.note = mailProblem(403, answer.data, relay.enabled);
  }
  // The address is left out on purpose.
  if (!answer.ok) console.warn('Login mail was not sent', { note: answer.note });
  return { ok: answer.ok, note: answer.note };
}

/** "Sent" only means Brevo took it. This reads Brevo's log to say where the last mail to this address went. */
export async function traceMail(email: string) {
  const key = mailKey();
  if (!key) return { ok: false, note: 'There is no Brevo key yet.' };
  const answer = await brevo(`/smtp/statistics/events?${new URLSearchParams({ email, days: '2', limit: '50', sort: 'desc' })}`, key);
  if (!answer.ok) return { ok: false, note: answer.note };
  return mailStory(Array.isArray(answer.data.events) ? answer.data.events : []);
}

/** How many mails are left today, or null when Brevo does not say. */
export async function mailsLeft(): Promise<{ left: number | null; note: string }> {
  const key = mailKey();
  if (!key) return { left: null, note: '' };
  const answer = await brevo('/account', key);
  const plan = (Array.isArray(answer.data.plan) ? answer.data.plan : []) as Array<{ creditsType?: string; credits?: number }>;
  const credits = plan.find((item) => item.creditsType === 'sendLimit')?.credits;
  return { left: typeof credits === 'number' ? credits : null, note: answer.note };
}

/** Keeps a pasted key only when Brevo accepts it. */
export async function saveMailKey(raw: string) {
  const key = raw.trim().replace(/^BREVO_API_KEY\s*=\s*/i, '').replace(/^["']|["']$/g, '').replace(/[\s\u200b\ufeff]/g, '');
  if (!key) return { ok: false, note: 'Paste the key first.' };
  if (/^xsmtpsib-/i.test(key)) return { ok: false, note: 'That is the SMTP key. Open the API Keys tab in Brevo and copy the key that starts with xkeysib-.' };
  if (!/^[\w-]{20,300}$/.test(key)) return { ok: false, note: 'That does not look like a Brevo key. It starts with xkeysib-.' };
  const answer = await brevo('/account', key);
  if (!answer.ok) return { ok: false, note: answer.note };
  shared.lockiePastedMailKey = key;
  shared.lockieMailKey = undefined;
  const temp = file(`${PASTED}.${randomUUID()}`);
  try {
    await writeFile(temp, `${NAME}=${key}\n`, { mode: 0o600 });
    await rename(temp, file(PASTED));
    return { ok: true, note: 'Brevo accepted the key, and it is saved. Now send yourself a test mail.' };
  } catch (error) {
    await unlink(temp).catch(() => {});
    console.warn('Brevo key could not be saved to disk', { code: (error as NodeJS.ErrnoException)?.code });
    return { ok: true, note: 'Brevo accepted the key, but the server could not save it, so it is lost at the next restart.' };
  }
}
