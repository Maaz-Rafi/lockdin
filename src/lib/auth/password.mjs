import { createHash, createHmac, randomBytes, scrypt as deriveKey, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(deriveKey);
export const ADMIN_COOKIE = 'lockdin_admin';
export const SESSION_SECONDS = 8 * 60 * 60;

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) {
    throw new Error('Use a password between 12 and 256 characters.');
  }
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64);
  return `scrypt:${salt}:${key.toString('hex')}`;
}

export function validPasswordHash(hash) {
  return /^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash || '');
}

export async function checkPassword(password, hash) {
  if (typeof password !== 'string' || password.length > 256 || !validPasswordHash(hash)) return false;
  const [, salt, expected] = hash.split(':');
  const key = await scrypt(password, salt, 64);
  return timingSafeEqual(key, Buffer.from(expected, 'hex'));
}

function version(config) {
  return createHash('sha256').update(`${config.email}:${config.passwordHash}`).digest('hex');
}

export function passwordConfigured(config) {
  return Boolean(config.email && config.secret?.length >= 32 && validPasswordHash(config.passwordHash));
}

export function issuePasswordSession(config, now = Date.now()) {
  if (!passwordConfigured(config)) throw new Error('Admin password is not configured.');
  const iat = Math.floor(now / 1000);
  const payload = Buffer.from(JSON.stringify({ email: config.email, iat, exp: iat + SESSION_SECONDS, version: version(config) })).toString('base64url');
  const signature = createHmac('sha256', config.secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function verifyPasswordSession(token, config, now = Date.now()) {
  if (!passwordConfigured(config) || typeof token !== 'string' || token.length > 2048) return false;
  try {
    const parts = token.split('.');
    if (parts.length !== 2 || !parts.every(part => /^[A-Za-z0-9_-]+$/.test(part))) return false;
    const [payload, signature] = parts;
    const expected = createHmac('sha256', config.secret).update(payload).digest();
    const actual = Buffer.from(signature, 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return false;
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString());
    const seconds = Math.floor(now / 1000);
    return session.email === config.email && session.version === version(config)
      && Number.isInteger(session.iat) && Number.isInteger(session.exp)
      && session.iat <= seconds && session.exp > seconds
      && session.exp - session.iat === SESSION_SECONDS;
  } catch { return false; }
}

export function isAllowedGoogleUser(user, email) {
  // The Google identity decides. The account's own email changes once its owner verifies a college email.
  return Boolean(email && user?.email_confirmed_at && user.identities?.some(identity =>
      identity.provider === 'google'
      && identity.identity_data?.email?.toLowerCase() === email.toLowerCase()
      && identity.identity_data?.email_verified === true));
}

export function safeAdminDestination(value) {
  // Only canonical admin paths; never allow external, encoded or backslash redirects.
  return typeof value === 'string' && /^\/admin(?:\/[a-zA-Z0-9_-]+)*$/.test(value) ? value : '/admin';
}

function normalizeHost(value) {
  return typeof value === 'string' ? value.split(',')[0].trim().toLowerCase() : '';
}

function isAllowedForwardedHost(host, url) {
  if (!host || /[\s/\\@]/.test(host)) return false;
  if (host === url.host.toLowerCase()) return true;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (appUrl) {
    try {
      const canonical = new URL(appUrl).host.toLowerCase();
      if (host === canonical || host === `www.${canonical}` || `www.${host}` === canonical) return true;
    } catch { /* Ignore malformed NEXT_PUBLIC_APP_URL */ }
  }
  if (process.env.VERCEL_ENV && /^[a-z0-9-]+\.vercel\.app$/i.test(host)) return true;
  return false;
}

export function effectiveOrigin(request) {
  try {
    const url = new URL(request.url);
    const fwdHost = normalizeHost(request.headers.get('x-forwarded-host') || request.headers.get('host'));
    const fwdProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
    const proto = fwdProto === 'https' || fwdProto === 'http'
      ? fwdProto
      : url.protocol.replace(':', '');
    if (fwdHost && isAllowedForwardedHost(fwdHost, url)) {
      return `${proto}://${fwdHost}`;
    }
    return url.origin;
  } catch {
    return '';
  }
}

export function isHttpsRequest(request) {
  return effectiveOrigin(request).startsWith('https://');
}

export function sameOrigin(request) {
  try {
    const origin = request.headers.get('origin');
    const expected = effectiveOrigin(request);
    return Boolean(origin && expected && origin === expected);
  }
  catch { return false; }
}

// Single-process local server: global cap cannot be bypassed by spoofing forwarded IP headers.
export function createLoginLimiter(limit = 5, windowMs = 15 * 60 * 1000) {
  let attempts = 0;
  let until = 0;
  return {
    attempt(now = Date.now()) {
      if (now >= until) { attempts = 0; until = now + windowMs; }
      if (attempts >= limit) return Math.max(1, Math.ceil((until - now) / 1000));
      attempts++;
      return 0;
    },
    reset() { attempts = 0; until = 0; },
  };
}
