const safe = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const WORDS = {
  signup: {
    subject: 'Your LOCKD.IN pass is waiting at the door',
    hello: (name) => `Hey ${name},`,
    body: 'Lockie checked the list and you look legit. Tap the button to verify your college email and walk in.',
    button: 'Verify and let me in',
  },
  login: {
    subject: 'Your LOCKD.IN login link',
    hello: (name) => `Back again, ${name}?`,
    body: 'No password, no problem. Tap the button and you are in.',
    button: 'Log me in',
  },
  move: {
    subject: 'Confirm your college email for LOCKD.IN',
    hello: (name) => `Hey ${name},`,
    body: (from) => `The LOCKD.IN account ${from} wants to use this college email from now on. If that is your account, tap the button. XP, notes and LOCKD+ all stay.`,
    button: 'Yes, this is me',
  },
};

/** The mail Lockie sends. Tables and inline styles, because Outlook ignores nearly everything newer. */
export function doorMail({ kind, name, link, code, from = '' }) {
  const words = WORDS[kind];
  const body = typeof words.body === 'function' ? words.body(from) : words.body;
  const hello = words.hello(name);
  const foot = 'Did not ask for this? Ignore it. Nothing happens, and the link dies on its own. Never share the link or the code with anyone.';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${safe(words.subject)}</title></head>
<body style="margin:0;padding:0;background:#fff3dc;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff3dc;"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;font-family:Segoe UI,Arial,sans-serif;color:#202b36;">
<tr><td style="background:#ff9f1c;border-radius:18px 18px 0 0;padding:20px 28px;font-size:22px;font-weight:900;letter-spacing:-0.5px;">LOCKD.IN</td></tr>
<tr><td style="background:#ffffff;border-radius:0 0 18px 18px;padding:28px;">
<p style="margin:0 0 12px;font-size:20px;font-weight:700;">${safe(hello)}</p>
<p style="margin:0 0 24px;font-size:16px;line-height:1.55;">${safe(body)}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#202b36;border-radius:12px;"><a href="${safe(link)}" style="display:inline-block;padding:14px 26px;color:#ffffff;font-size:16px;font-weight:700;text-decoration:none;">${safe(words.button)}</a></td></tr></table>
<p style="margin:26px 0 6px;font-size:14px;color:#4b5967;">Started on another device? Type this code there:</p>
<p style="margin:0 0 24px;font-size:30px;font-weight:800;letter-spacing:8px;">${safe(code)}</p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#4b5967;">Works once, for 2 hours. ${safe(foot)}</p>
</td></tr>
<tr><td style="padding:16px 28px;font-size:12px;color:#6b5a36;">LOCKD.IN, for TAPMI Bengaluru students. tapmi-lockd.in</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${hello}\n\n${body}\n\n${words.button}: ${link}\n\nStarted on another device? Type this code there: ${code}\n\nWorks once, for 2 hours. ${foot}\n\nLOCKD.IN, for TAPMI Bengaluru students`;
  return { subject: words.subject, html, text };
}

/**
 * Brevo's answer in plain words, with the next step.
 * @param {number} status @param {{ message?: unknown, code?: unknown } | null} answer
 * @param {boolean} [sending] Brevo's own switch for transactional mail, when it is known.
 */
export function mailProblem(status, answer, sending) {
  const message = String(answer?.message ?? '').slice(0, 300);
  const code = String(answer?.code ?? '');
  if (/unrecogni[sz]ed IP/i.test(message)) {
    const ip = /(\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f]*:[0-9a-f:]+)/i.exec(message)?.[1];
    return `Brevo does not know your server yet${ip ? ` (${ip})` : ''}. In Brevo open Security, then Authorised IPs, and add it there.`;
  }
  if (status === 401 || code === 'unauthorized') return 'Brevo does not know this key. Copy the whole API key again. It starts with xkeysib-.';
  if (status === 402 || code === 'not_enough_credits') return 'Today’s free Brevo mails are used up. They start again tomorrow.';
  if (/not (yet )?activated/i.test(message) || (status === 403 && sending === false)) return 'Your key is fine, but Brevo has not switched on sending for your account yet. In Brevo open a support ticket and ask them to activate transactional emails.';
  if (status === 403 || code === 'permission_denied') return `Brevo did not allow this${message ? `. It said: "${message}"` : ''}. ${sending ? 'Sending is on for your account, so it is the key: edit it in Brevo' : 'If the key has restricted access, edit it in Brevo'} and allow Account (read) and Transactional emails (read and write).`;
  if (/sender/i.test(message)) return 'Brevo does not accept the "from" address yet. Finish the domain step in Brevo, so its status says Authenticated.';
  if (status === 429) return 'Brevo is busy. Please try again in a minute.';
  return message ? `Brevo said: ${message}` : 'Brevo did not answer. Please try again.';
}

const QUARANTINE = 'If it is not in Inbox, Junk or Other, open security.microsoft.com/quarantine with that college account: Microsoft may be holding it there.';

/**
 * What happened to the newest mail, from Brevo's own log.
 * @param {Array<{ event?: string, reason?: string, messageId?: string, date?: string }>} events
 */
export function mailStory(events) {
  const newest = [...events].sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')))[0];
  if (!newest) return { ok: false, note: 'Brevo has nothing in its log for this address yet. It can take a few minutes, so try again shortly.' };
  const mine = events.filter((item) => item.messageId === newest.messageId);
  const find = (...names) => mine.find((item) => names.includes(String(item.event)));
  const why = (item) => (item.reason ? ` Reason: "${String(item.reason).slice(0, 300)}"` : '');
  if (find('opened', 'clicks', 'loadedByProxy')) return { ok: true, note: 'It arrived and was opened.' };
  let hit = find('error', 'invalid');
  if (hit) return { ok: false, note: `Brevo never sent it out.${why(hit)}` };
  hit = find('blocked', 'hardBounces', 'bounces', 'spam');
  if (hit) return { ok: false, note: `It was refused or stopped.${why(hit)} Brevo may now skip this address: look under Transactional, Settings, Blocked contacts.` };
  hit = find('delivered');
  if (hit) {
    const seconds = Math.round((Date.parse(String(hit.date)) - Date.parse(String(find('requests')?.date))) / 1000);
    const after = seconds >= 0 ? ` ${seconds < 90 ? `${seconds} seconds` : `${Math.round(seconds / 60)} minutes`} after Brevo got it` : '';
    const slow = find('deferred', 'softBounces') ? ' It made Brevo wait and try again first.' : '';
    return { ok: true, note: `The college mail server took it${after}.${slow} ${QUARANTINE}` };
  }
  hit = find('deferred', 'softBounces');
  if (hit) return { ok: false, note: `The college mail server is making it wait. Brevo keeps trying on its own.${why(hit)}` };
  return { ok: false, note: 'Brevo has it, but the college mail server has not answered yet. Try again in a few minutes.' };
}
