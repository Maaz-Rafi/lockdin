import { doorSettings } from '@/lib/auth/door';
import { mailReady, mailsLeft, saveMailKey, sendMail, traceMail } from '@/lib/auth/mail';
import { googleConfigured } from '@/lib/auth/admin';
import { readCollegeEmail } from '@/lib/auth/college.mjs';
import { adminContext, audit, body, failure, json, LearningError, rateLimit } from '@/lib/learning/server';

const FROM = /^[a-z0-9._-]{1,60}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** Password and link login need the Email provider in Supabase. Null when Supabase did not answer. */
async function emailLoginOn() {
  if (!googleConfigured()) return null;
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! }, cache: 'no-store', signal: AbortSignal.timeout(5000),
    });
    return response.ok ? (await response.json()).external?.email === true : null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const count = (verified: boolean) => {
      const query = db.from('profiles').select('id', { count: 'exact', head: true }).not('email', 'like', '%@lockdin.invalid');
      return verified ? query.not('college_verified_at', 'is', null) : query.is('college_verified_at', null).in('status', ['approved', 'pending']);
    };
    const [settings, mails, emailLogin, verified, waiting] = await Promise.all([doorSettings(db), mailsLeft(), emailLoginOn(), count(true), count(false)]);
    return json({ ...settings, key: mailReady(), left: mails.left, mailNote: mails.note, emailLogin, verified: verified.count ?? 0, waiting: waiting.count ?? 0 });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = await body(request, 4096);
    const settings = await doorSettings(db);
    if (!settings.ready) throw new LearningError(503, 'Run the new SQL in Supabase first.');
    if (input.action === 'save-key') {
      const result = await saveMailKey(typeof input.key === 'string' ? input.key : '');
      // The key itself is never logged, stored in the database or sent back.
      if (result.ok) await audit(db, actor, 'login_mail_key', 'student_login', 'brevo');
      return json(result);
    }
    if (input.action === 'test') {
      const from = typeof input.from === 'string' ? input.from.trim().toLowerCase() : settings.mailFrom;
      const to = readCollegeEmail(input.to);
      if (!FROM.test(from)) throw new LearningError(400, 'The "from" address does not look like an email.');
      if (!to) throw new LearningError(400, 'Send the test to a college email, so you see what students will see.');
      await rateLimit(db, 'door:admin-test', 10, 3600);
      const sent = await sendMail(from, { email: to.email, name: 'LOCKD.IN admin' }, {
        subject: 'Test mail from LOCKD.IN',
        html: '<p style="font-family:Segoe UI,Arial,sans-serif;font-size:16px">It works. If this is in Junk, press "Not junk" once.</p>',
        text: 'It works. If this is in Junk, press "Not junk" once.',
      });
      if (sent.ok && from !== settings.mailFrom) {
        const { error } = await db.from('student_login_settings').update({ mail_from: from }).eq('id', true);
        if (error) throw new LearningError(503, 'The mail went out, but the address could not be saved.');
      }
      return json({ ok: sent.ok, note: sent.ok ? `Brevo took the mail for ${to.email}. Look in the inbox and in Junk. Not there after 2 minutes? Press "Where is it?".` : sent.note });
    }
    if (input.action === 'trace') {
      const to = readCollegeEmail(input.to);
      if (!to) throw new LearningError(400, 'Type the college email the mail went to.');
      await rateLimit(db, 'door:admin-trace', 30, 3600);
      return json(await traceMail(to.email));
    }
    if (input.action === 'college-only' && typeof input.on === 'boolean') {
      if (input.on && !mailReady()) throw new LearningError(409, 'Save the Brevo key first, or nobody could get in.');
      const { data, error } = await db.rpc('set_college_only', { p_on: input.on });
      if (error?.code === '22023') throw new LearningError(409, 'First sign up yourself with your own college email. That proves the mails arrive.');
      if (error) {
        console.warn('College-only switch failed', { code: error.code, message: error.message });
        throw new LearningError(503, 'The switch could not be changed. Run the newest SQL in Supabase, then try again.');
      }
      await audit(db, actor, input.on ? 'college_only_on' : 'college_only_off', 'student_login', 'switch');
      return json({ ok: true, note: input.on ? `On. ${data} old accounts now have to verify their college email.` : `Off. ${data} Gmail accounts work again.` });
    }
    throw new LearningError(400, 'Unknown action.');
  } catch (error) {
    return failure(error);
  }
}
