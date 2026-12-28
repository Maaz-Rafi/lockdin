// Pure text rules, used by the page while a student types and by the server.
export const COLLEGE_DOMAIN = 'learner.manipal.edu';
// The same rule stands in the database: lockdin_private.is_college_email.
const COLLEGE = /^([a-z0-9][a-z0-9._-]{0,60})\.tapmiblr(20\d{2})@learner\.manipal\.edu$/;

/** Reads what a student typed. "aarav.tapmiblr2026" is enough. Null when it is not a TAPMI Bengaluru student email. */
export function readCollegeEmail(raw) {
  if (typeof raw !== 'string' || raw.length > 200) return null;
  let email = raw.trim().toLowerCase();
  if (email && !email.includes('@')) email += `@${COLLEGE_DOMAIN}`;
  const match = COLLEGE.exec(email);
  return match ? { email, first: match[1], year: match[2] } : null;
}

/** A name to start with when a student only gave an email: "aarav1" becomes "Aarav". */
export function nameFrom(first) {
  const word = String(first).replace(/\d+$/, '').split(/[._-]+/).filter(Boolean).join(' ');
  return word.replace(/\b[a-z]/g, (letter) => letter.toUpperCase()) || 'Student';
}

export function cleanName(raw) {
  const name = typeof raw === 'string' ? raw.normalize('NFKC').replace(/\s+/g, ' ').trim() : '';
  return name.length >= 2 && name.length <= 60 && /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u.test(name) ? name : null;
}
