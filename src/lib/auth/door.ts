import 'server-only';
import { cookies } from 'next/headers';
import type { SupabaseClient } from '@supabase/supabase-js';
import { doorContext, LearningError } from '@/lib/learning/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { readGuideSettings } from '@/lib/guide/server';
import { resolveStudentMode } from '@/lib/guide/mode.mjs';
import { SITE_URL } from '@/lib/seo';
import {
  cleanName, codeFingerprint, DOOR_COOKIE, fingerprint, hideEmail, isToken, LINK_HOURS, nameFrom, newCode, newToken,
  passwordProblem, readCollegeEmail, seal, unseal,
} from './college.mjs';
import { mailReady, sendMail } from './mail';
import { doorMail } from './mail-text.mjs';
import { effectiveOrigin, isHttpsRequest } from './password.mjs';
import { COMMUNITY_INVITE_COOKIE, communityInviteDestination } from './student-policy.mjs';

type Link = {
  token_hash: string; kind: 'enter' | 'move'; email: string; full_name: string | null; user_id: string | null; browser_hash: string;
  code_hash: string; sealed_password: string | null; expires_at: string; used_at: string | null;
};
type Account = { id: string; auth_email: string; verified: boolean; google: boolean; status: string; paid: boolean };

const NOT_COLLEGE = 'Only TAPMI Bengaluru emails get past Lockie. Yours looks like name.tapmiblr2026@learner.manipal.edu.';
const BUSY = 'The door is crowded right now. Wait a minute and try again.';
const BROKEN = 'Something jammed at the door. Please try again.';

/** The switch in Admin. Before the database update has run, everything stays as it was. */
export async function doorSettings(db: SupabaseClient) {
  const { data, error } = await db.from('student_login_settings').select('college_only, mail_from').maybeSingle();
  return { ready: !error && Boolean(data), collegeOnly: Boolean(data?.college_only), mailFrom: data?.mail_from ?? 'noreply@tapmi-lockd.in' };
}

/** What the login pages need to know. */
export async function doorState() {
  try {
    const settings = await doorSettings(doorContext().db);
    return { college: settings.ready && mailReady(), collegeOnly: settings.collegeOnly };
  } catch {
    return { college: false, collegeOnly: false };
  }
}

async function limit(db: SupabaseClient, key: string, most: number, seconds: number, message: string) {
  const { data, error } = await db.rpc('learning_rate_limit', { p_key: `door:${key}`, p_limit: most, p_seconds: seconds });
  if (error) throw new LearningError(503, BROKEN);
  if (!data) throw new LearningError(429, message, 'SLOW_DOWN');
}
/** Caddy writes the visitor's address last. Only a fingerprint is used. The whole campus can share one, so limits by address stay wide. */
const visitor = (request: Request) => fingerprint((request.headers.get('x-forwarded-for') ?? '').split(',').at(-1)?.trim() || 'local').slice(0, 24);

async function account(db: SupabaseClient, email: string): Promise<Account | null> {
  const { data, error } = await db.rpc('college_account', { p_email: email });
  if (error) throw new LearningError(503, BROKEN);
  return (data as Account[])[0] ?? null;
}

async function browserKey() {
  const value = (await cookies()).get(DOOR_COOKIE)?.value;
  return isToken(value) ? (value as string) : null;
}

async function send(db: SupabaseClient, request: Request, link: {
  kind: 'enter' | 'move'; words: 'signup' | 'login' | 'move'; email: string; name: string; password?: string; userId?: string; from?: string;
}) {
  const settings = await doorSettings(db);
  if (!settings.ready || !mailReady()) throw new LearningError(503, 'College email login is not switched on yet. Please try again later.');
  const again = 'We already sent you a few mails. Check Junk too, or wait 10 minutes.';
  const who = fingerprint(link.email).slice(0, 32);
  await limit(db, `ip:${visitor(request)}`, 120, 3600, BUSY);
  await limit(db, `mail:${who}`, 3, 600, again);
  await limit(db, `day:${who}`, 8, 86400, 'That is enough mails for one day. Use one we sent, or try again tomorrow.');
  // Invented addresses can never use up the mails that real students need to log in.
  if (link.words !== 'login') await limit(db, 'new', 200, 86400, 'So many people joined today that the door is full. Please come back tomorrow.');

  const browser = (await browserKey()) ?? newToken();
  const token = newToken();
  const code = newCode();
  const { error } = await db.from('student_login_links').insert({
    token_hash: fingerprint(token), kind: link.kind, email: link.email, full_name: link.name, user_id: link.userId ?? null,
    browser_hash: fingerprint(browser), code_hash: codeFingerprint(code, browser),
    sealed_password: link.password ? seal(link.password, browser) : null,
    expires_at: new Date(Date.now() + LINK_HOURS * 3600_000).toISOString(),
  });
  if (error) throw new LearningError(503, BROKEN);
  // A link only ever points to our own site, whatever address the request claims to come from.
  const here = effectiveOrigin(request);
  const site = here && here === process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ? here : SITE_URL;
  const mail = doorMail({ kind: link.words, name: link.name.split(' ')[0], link: `${site}/verify/${token}`, code, from: link.from });
  const sent = await sendMail(settings.mailFrom, { email: link.email, name: link.name }, mail);
  if (!sent.ok) {
    await db.from('student_login_links').delete().eq('token_hash', fingerprint(token));
    throw new LearningError(503, 'The mail did not go out. Please try again in a few minutes.', 'MAIL_FAILED');
  }
  (await cookies()).set(DOOR_COOKIE, browser, { httpOnly: true, secure: isHttpsRequest(request), sameSite: 'lax', path: '/', maxAge: LINK_HOURS * 3600 });
  // Old links are of no use to anyone.
  await db.from('student_login_links').delete().lt('expires_at', new Date(Date.now() - 86400_000).toISOString());
  return { sent: true, email: link.email };
}

/** Sign up and "email me a link" are the same thing: the answer never says who already has an account. */
export async function sendDoorLink(request: Request, input: Record<string, unknown>) {
  const { db } = doorContext(request);
  const college = readCollegeEmail(input.email);
  if (!college) throw new LearningError(400, NOT_COLLEGE, 'NOT_COLLEGE');
  const joining = input.action === 'signup';
  const name = joining ? cleanName(input.name) : nameFrom(college.first);
  if (!name) throw new LearningError(400, 'Lockie needs your name. Letters only, no codes.', 'NAME');
  const password = joining && typeof input.password === 'string' && input.password ? input.password : undefined;
  if (password) {
    const wrong = passwordProblem(password, college.email);
    if (wrong) throw new LearningError(400, wrong, 'PASSWORD');
  }
  const known = await account(db, college.email);
  const words = known?.verified ? 'login' as const : 'signup' as const;
  return send(db, request, { kind: 'enter', words, email: college.email, name, password });
}

/** A student signed in with an old Gmail account proves the college email that belongs to them. */
export async function sendMoveLink(request: Request, input: Record<string, unknown>) {
  const { db } = doorContext(request);
  const college = readCollegeEmail(input.email);
  if (!college) throw new LearningError(400, NOT_COLLEGE, 'NOT_COLLEGE');
  const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser();
  if (!user?.email) throw new LearningError(401, 'Sign in with your old Gmail account first.');
  const { data: profile, error } = await db.from('profiles').select('id, full_name, status, college_verified_at').eq('id', user.id).maybeSingle();
  if (error || !profile) throw new LearningError(503, BROKEN);
  if (profile.college_verified_at) throw new LearningError(409, 'This account already has a college email.');
  if (!['pending', 'approved'].includes(profile.status)) throw new LearningError(403, 'This account is blocked. Contact the administrator.');
  await refuseTaken(db, college.email, user.id);
  return send(db, request, {
    kind: 'move', words: 'move', email: college.email, name: cleanName(profile.full_name) ?? nameFrom(college.first), userId: user.id, from: hideEmail(user.email),
  });
}

/** A second account on the same college email may only step aside when nothing of value is on it. */
async function refuseTaken(db: SupabaseClient, email: string, mine: string) {
  const other = await account(db, email);
  if (!other || other.id === mine) return null;
  if (other.google || other.paid) throw new LearningError(409, 'That college email already belongs to another LOCKD.IN account. Log in with it, or ask the administrator to help.', 'TAKEN');
  return other;
}

const LINK_FIELDS = 'token_hash, kind, email, full_name, user_id, browser_hash, code_hash, sealed_password, expires_at, used_at';
async function findLink(db: SupabaseClient, token: unknown): Promise<Link | null> {
  if (!isToken(token)) return null;
  const { data, error } = await db.from('student_login_links').select(LINK_FIELDS).eq('token_hash', fingerprint(token)).maybeSingle();
  if (error) throw new LearningError(503, BROKEN);
  return data as Link | null;
}

/** Shows what a link is for without using it up, because Outlook opens links by itself to check them. */
export async function peekLink(token: string) {
  const { db } = doorContext();
  const link = await findLink(db, token);
  if (!link || link.used_at || Date.parse(link.expires_at) < Date.now()) return { state: link?.used_at ? 'used' as const : 'expired' as const };
  const browser = await browserKey();
  const same = Boolean(browser) && fingerprint(browser) === link.browser_hash;
  const college = readCollegeEmail(link.email);
  return {
    state: 'ok' as const, kind: link.kind, email: link.email, name: link.full_name ?? '', year: college?.year ?? '',
    /** An old account can only be moved in the browser that asked for it, so nobody can be tricked into lending an email. */
    elsewhere: link.kind === 'move' && !same,
    askPassword: link.kind === 'enter' && !same && Boolean(link.sealed_password),
  };
}

export async function openLink(request: Request, input: Record<string, unknown>) {
  const { db } = doorContext(request);
  await limit(db, `open:${visitor(request)}`, 300, 3600, BUSY);
  const link = await findLink(db, input.token);
  if (!link) throw new LearningError(410, 'This link is not valid any more. Ask for a new one.', 'LINK');
  const browser = await browserKey();
  const same = browser !== null && fingerprint(browser) === link.browser_hash;
  if (link.kind === 'move' && !same) throw new LearningError(409, 'Open this link in the browser where you signed in with Gmail, or type the code there.', 'ELSEWHERE');
  const typed = !same && typeof input.password === 'string' && input.password ? input.password : null;
  if (typed) {
    const wrong = passwordProblem(typed, link.email);
    if (wrong) throw new LearningError(400, wrong, 'PASSWORD');
  }
  return walkIn(db, link, same && browser && link.sealed_password ? unseal(link.sealed_password, browser) : typed);
}

/** The six digits from the mail, typed in the browser that asked for them. */
export async function enterCode(request: Request, input: Record<string, unknown>) {
  const { db } = doorContext(request);
  const code = typeof input.code === 'string' ? input.code.replace(/\s/g, '') : '';
  const browser = await browserKey();
  if (!/^\d{6}$/.test(code)) throw new LearningError(400, 'The code has 6 digits.', 'CODE');
  if (!browser) throw new LearningError(410, 'This code is too old. Ask for a new mail.', 'LINK');
  // Mails can be minutes late, so the code of an earlier mail to the same address still works. At most three count, and
  // tries are counted together, so asking for many mails does not make a code easy to guess.
  const { data, error } = await db.from('student_login_links').select(LINK_FIELDS).eq('browser_hash', fingerprint(browser))
    .is('used_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(3);
  if (error) throw new LearningError(503, BROKEN);
  const [newest, ...older] = data as Link[];
  if (!newest) throw new LearningError(410, 'This code is too old. Ask for a new mail.', 'LINK');
  await limit(db, `code:${newest.token_hash.slice(0, 40)}`, 6, LINK_HOURS * 3600, 'Too many wrong codes. Ask for a new mail.');
  const link = [newest, ...older].find((item) => item.email === newest.email && item.kind === newest.kind && item.user_id === newest.user_id
    && item.code_hash === codeFingerprint(code, browser));
  if (!link) throw new LearningError(400, 'That is not the code. Check the mail again.', 'CODE');
  return walkIn(db, link, link.sealed_password ? unseal(link.sealed_password, browser) : null);
}

/** Uses the link up, makes or updates the account, and signs the student in. A failure gives the link back. */
async function walkIn(db: SupabaseClient, link: Link, password: string | null) {
  const now = new Date().toISOString();
  const claimed = await db.from('student_login_links').update({ used_at: now })
    .eq('token_hash', link.token_hash).is('used_at', null).gt('expires_at', now).select('token_hash').maybeSingle();
  if (claimed.error) throw new LearningError(503, BROKEN);
  if (!claimed.data) throw new LearningError(410, 'This link was already used or is too old. Ask for a new one.', 'LINK');
  try {
    const id = link.kind === 'move' ? await moveAccount(db, link) : await enterAccount(db, link, password);
    await openSession(db, link.email);
    await db.from('student_login_links').update({ used_at: now, sealed_password: null }).eq('email', link.email);
    return { to: await destination(db, id) };
  } catch (error) {
    await db.from('student_login_links').update({ used_at: null }).eq('token_hash', link.token_hash);
    throw error instanceof LearningError ? error : new LearningError(503, BROKEN);
  }
}

async function verified(db: SupabaseClient, id: string, email: string) {
  const { error } = await db.rpc('verify_college_student', { p_student: id, p_email: email, p_name: null });
  if (error) throw new LearningError(503, BROKEN);
  return id;
}

async function enterAccount(db: SupabaseClient, link: Link, password: string | null) {
  let known = await account(db, link.email);
  if (known && !known.verified && !known.google) {
    // Somebody typed this address into the sign-in service without ever opening its mail. That may not have been the
    // student, so nothing of it is kept, least of all its password. Such an account could never be used.
    if (known.status !== 'pending') throw new LearningError(403, 'This account is blocked. Contact the administrator.');
    const { error } = await db.auth.admin.deleteUser(known.id);
    if (error) throw new LearningError(503, BROKEN);
    known = null;
  }
  if (known) {
    const change = { ...(known.auth_email.toLowerCase() !== link.email ? { email: link.email } : {}), ...(password ? { password } : {}) };
    if (Object.keys(change).length) {
      const { error } = await db.auth.admin.updateUserById(known.id, { ...change, email_confirm: true });
      if (error) throw new LearningError(503, BROKEN);
    }
    return verified(db, known.id, link.email);
  }
  const { data, error } = await db.auth.admin.createUser({
    email: link.email, email_confirm: true, user_metadata: { full_name: link.full_name }, ...(password ? { password } : {}),
  });
  if (error || !data.user) throw new LearningError(503, BROKEN);
  return verified(db, data.user.id, link.email);
}

async function moveAccount(db: SupabaseClient, link: Link) {
  const id = link.user_id as string;
  const other = await refuseTaken(db, link.email, id);
  if (other) {
    const { error } = await db.rpc('retire_fresh_account', { p_student: other.id });
    const freed = error ? { error } : await db.auth.admin.updateUserById(other.id, { email: `replaced-${other.id}@lockdin.invalid`, email_confirm: true });
    if (freed.error) throw new LearningError(503, BROKEN);
  }
  const { error } = await db.auth.admin.updateUserById(id, { email: link.email, email_confirm: true });
  if (error) throw new LearningError(503, BROKEN);
  return verified(db, id, link.email);
}

/** Signs this browser in without a password. The one-time key goes straight from the sign-in service to this server. */
export async function openSession(db: SupabaseClient, email: string) {
  const { data, error } = await db.auth.admin.generateLink({ type: 'magiclink', email });
  if (error || !data.properties?.hashed_token) throw new LearningError(503, error?.status === 429 ? BUSY : BROKEN);
  const session = await (await createServerSupabaseClient()).auth.verifyOtp({ type: 'email', token_hash: data.properties.hashed_token });
  if (session.error) {
    console.warn('Login session could not be opened', { status: session.error.status, code: session.error.code });
    throw new LearningError(503, session.error.status === 429 ? BUSY : BROKEN);
  }
}

export async function passwordLogin(request: Request, input: Record<string, unknown>) {
  const { db } = doorContext(request);
  const college = readCollegeEmail(input.email);
  if (!college) throw new LearningError(400, NOT_COLLEGE, 'NOT_COLLEGE');
  if (typeof input.password !== 'string' || !input.password || input.password.length > 200) throw new LearningError(400, 'Type your password, or get a link instead.', 'PASSWORD');
  await limit(db, `try:${visitor(request)}`, 200, 900, BUSY);
  await limit(db, `password:${fingerprint(college.email).slice(0, 32)}`, 8, 900, 'Too many tries. Get a login link instead, or wait 15 minutes.');
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: college.email, password: input.password });
  if (error?.status === 429) throw new LearningError(429, BUSY);
  if (error && (error.status ?? 500) >= 500) throw new LearningError(503, BROKEN);
  const wrong = new LearningError(401, 'Wrong email or password. No password yet? Get a link instead.', 'WRONG');
  if (error || !data.user) throw wrong;
  const { data: profile } = await db.from('profiles').select('college_verified_at').eq('id', data.user.id).maybeSingle();
  if (!profile?.college_verified_at) {
    await supabase.auth.signOut({ scope: 'local' });
    throw wrong;
  }
  return { to: await destination(db, data.user.id) };
}

/** Where a student lands: the invite they came for, else their own home. */
export async function destination(db: SupabaseClient, studentId: string) {
  const jar = await cookies();
  const invite = communityInviteDestination(jar.get(COMMUNITY_INVITE_COOKIE)?.value);
  if (invite) {
    jar.delete(COMMUNITY_INVITE_COOKIE);
    return invite;
  }
  const { data: profile } = await db.from('profiles').select('*').eq('id', studentId).maybeSingle();
  return resolveStudentMode({ profile, guideSettings: await readGuideSettings() }).mode === 'guide' ? '/guide' : '/dashboard';
}
