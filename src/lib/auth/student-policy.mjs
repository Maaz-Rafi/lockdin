export const STUDENT_PATHS = ['/dashboard', '/notifications', '/subjects', '/vault', '/prompts', '/study-companion', '/rescue-kit', '/toppers', '/doubts', '/community', '/quiz', '/arena', '/leaderboard', '/offline-packs', '/subscription-required', '/premium', '/my-subscription', '/profile', '/settings', '/feedback'];
export const isStudentPath = path => STUDENT_PATHS.some(prefix => path === prefix || path.startsWith(`${prefix}/`));

export const COMMUNITY_INVITE_COOKIE = 'lockdin_community_invite';
const inviteRoom = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const inviteToken = /^[A-Za-z0-9_-]{43}$/;

export function communityInvite(room, token) {
  return typeof room === 'string' && typeof token === 'string' && inviteRoom.test(room) && inviteToken.test(token)
    ? room + ':' + token : null;
}

export function communityInviteDestination(value) {
  const [room, token, extra] = typeof value === 'string' ? value.split(':') : [];
  return extra === undefined && communityInvite(room, token) ? '/community?' + new URLSearchParams({room, invite:token}) : null;
}

export function studentDecision(user, profile, lookupFailed = false) {
  if (!user) return { authorized: false, status: 401, reason: 'session' };
  const google = typeof user.email === 'string' && user.email.length > 0 && user.email_confirmed_at && user.identities?.some(identity => identity.provider === 'google'
    && identity.identity_data?.email?.toLowerCase() === user.email?.toLowerCase()
    && identity.identity_data?.email_verified === true);
  // Set by the database only after a mail to the college address was opened.
  const college = Boolean(profile && profile.id === user.id && profile.college_verified_at);
  if (!google && !college && !lookupFailed) return { authorized: false, status: 403, reason: 'identity' };
  if (lookupFailed) return { authorized: false, status: 503, reason: 'unavailable' };
  if (!profile || profile.id !== user.id) return { authorized: false, status: 403, reason: 'profile' };
  if (profile.status !== 'approved') return { authorized: false, status: 403, reason: ['pending', 'suspended', 'banned'].includes(profile.status) ? profile.status : 'profile' };
  return { authorized: true, status: 200, reason: 'approved' };
}
