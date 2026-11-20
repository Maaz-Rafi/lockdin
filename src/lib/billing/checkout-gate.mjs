const STAGING_SUPABASE_URL = 'https://hlhjukqalaprooxxqqje.supabase.co';
const LOCAL_SUPABASE_RE = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/;

function testCheckoutAllowlistRequired(env) {
  return env.NEXT_PUBLIC_SUPABASE_URL === STAGING_SUPABASE_URL;
}

function testCheckoutUsers(env) {
  return (env.MEMBERSHIP_TEST_CHECKOUT_USERS ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function isStagingOrLocalBillingTarget(env = process.env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  if (url === STAGING_SUPABASE_URL) return true;
  return env.NODE_ENV !== 'production' && LOCAL_SUPABASE_RE.test(url);
}

export function isTestRazorpayConfigured(env = process.env) {
  const key = (env.RAZORPAY_KEY_ID ?? '').trim();
  const secret = (env.RAZORPAY_KEY_SECRET ?? '').trim();
  return /^rzp_test_[a-zA-Z0-9]+$/.test(key) && secret.length > 0;
}

export function isStudentAllowedForTestCheckout(studentId, env = process.env) {
  const users = testCheckoutUsers(env);
  // Staging can contain real approved accounts. Require explicit authorization
  // there even when the Preview is opened from a local development server.
  // Purely local Supabase remains convenient for isolated development.
  if (!users.length) return !testCheckoutAllowlistRequired(env);
  return Boolean(studentId) && users.includes(studentId);
}

export function isTestCheckoutEnabled(studentId, env = process.env) {
  // Keep checkout paused until a separate explicit environment change resumes it.
  if (env.MEMBERSHIP_CHECKOUT_ENABLED !== 'true') return false;
  if (env.MEMBERSHIP_TEST_CHECKOUT !== 'true') return false;
  if (!isStagingOrLocalBillingTarget(env)) return false;
  if (!isTestRazorpayConfigured(env)) return false;
  return isStudentAllowedForTestCheckout(studentId, env);
}

export function getBillingDiagnostics(env = process.env) {
  const targetOk = isStagingOrLocalBillingTarget(env);
  const key = (env.RAZORPAY_KEY_ID ?? '').trim();
  const hasLiveKey = key.startsWith('rzp_live_');
  const credentialsOk = isTestRazorpayConfigured(env);
  const flagEnabled = env.MEMBERSHIP_TEST_CHECKOUT === 'true';
  const checkoutEnabled = env.MEMBERSHIP_CHECKOUT_ENABLED === 'true';
  const allowlistConfigured = testCheckoutUsers(env).length > 0;
  const allowlistRequired = testCheckoutAllowlistRequired(env);
  return {
    targetOk,
    credentialsOk,
    hasLiveKey,
    flagEnabled,
    checkoutEnabled,
    allowlistConfigured,
    allowlistRequired,
    enabled: targetOk && credentialsOk && flagEnabled && checkoutEnabled && (!allowlistRequired || allowlistConfigured),
  };
}
