const STAGING_SUPABASE_URL = 'https://hlhjukqalaprooxxqqje.supabase.co';
const LOCAL_SUPABASE_RE = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/;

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
  const raw = (env.MEMBERSHIP_TEST_CHECKOUT_USERS ?? '').trim();
  if (!raw) return true;
  if (!studentId) return false;
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .includes(studentId);
}

export function isTestCheckoutEnabled(studentId, env = process.env) {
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
  const allowlistConfigured = Boolean((env.MEMBERSHIP_TEST_CHECKOUT_USERS ?? '').trim());
  return {
    targetOk,
    credentialsOk,
    hasLiveKey,
    flagEnabled,
    allowlistConfigured,
    enabled: targetOk && credentialsOk && flagEnabled,
  };
}
