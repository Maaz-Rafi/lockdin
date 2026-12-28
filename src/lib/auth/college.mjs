import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, randomInt } from 'node:crypto';

export { cleanName, nameFrom, readCollegeEmail } from './college-email.mjs';
export const LINK_HOURS = 2;
export const DOOR_COOKIE = 'lockdin_door';

const LAZY = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwertyui', 'qwerty123', 'iloveyou', 'lockdin123', 'tapmi2026', 'tapmi123']);
/** What is wrong with a password, or an empty text when it is fine. */
export function passwordProblem(password, email = '') {
  if (typeof password !== 'string' || password.length < 8) return 'Use at least 8 characters for the password.';
  // The sign-in service only looks at the first 72 bytes.
  if (Buffer.byteLength(password) > 72) return 'That password is too long. Keep it under 72 characters.';
  const low = password.toLowerCase();
  if (LAZY.has(low) || new Set(low).size < 3 || low === email || low === email.split('@')[0]) return 'That password is too easy to guess. Try something only you would think of.';
  return '';
}

export const fingerprint = (value) => createHash('sha256').update(String(value)).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
export const isToken = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
/** The code is short, so its fingerprint is mixed with the browser it belongs to. */
export const codeFingerprint = (code, browser) => fingerprint(`${browser}:${code}`);

const keyFor = (browser) => Buffer.from(hkdfSync('sha256', browser, 'lockdin-door', 'password', 32));
/** Hides a chosen password until the mail is opened. Only the same browser can bring it back, a copy of the database cannot. */
export function seal(password, browser) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFor(browser), iv);
  const text = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), text]).toString('base64url');
}
export function unseal(sealed, browser) {
  try {
    const raw = Buffer.from(sealed, 'base64url');
    const open = createDecipheriv('aes-256-gcm', keyFor(browser), raw.subarray(0, 12));
    open.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([open.update(raw.subarray(28)), open.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** "aarav@gmail.com" becomes "aa***@gmail.com", enough to recognise your own. */
export const hideEmail = (email) => String(email).replace(/^(.{1,2})[^@]*/, '$1***');
