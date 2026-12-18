const STAGING_SUPABASE_URL = 'https://hlhjukqalaprooxxqqje.supabase.co';
const PRODUCTION_SUPABASE_URL = 'https://cbspfkhtjigovxjhfrst.supabase.co';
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

export function isProductionBillingApproved(env = process.env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  return url === PRODUCTION_SUPABASE_URL && env.BILLING_PRODUCTION_APPROVED === 'true';
}

export function isBillingTargetAllowed(env = process.env) {
  return isStagingOrLocalBillingTarget(env) || isProductionBillingApproved(env);
}

export function isTestRazorpayConfigured(env = process.env) {
  const key = (env.RAZORPAY_KEY_ID ?? '').trim();
  const secret = (env.RAZORPAY_KEY_SECRET ?? '').trim();
  return /^rzp_test_[a-zA-Z0-9]+$/.test(key) && secret.length > 0;
}

export function isLiveRazorpayConfigured(env = process.env) {
  const key = (env.RAZORPAY_KEY_ID ?? '').trim();
  const secret = (env.RAZORPAY_KEY_SECRET ?? '').trim();
  return /^rzp_live_[a-zA-Z0-9]+$/.test(key) && secret.length > 0;
}

export function isStudentAllowedForTestCheckout(studentId, env = process.env) {
  const users = testCheckoutUsers(env);
  // Staging can contain real approved accounts. Require explicit authorization
  // there even when the Preview is opened from a local development server.
  // Purely local Supabase and approved Production allow all approved students unless an allowlist is set.
  if (!users.length) return !testCheckoutAllowlistRequired(env);
  return Boolean(studentId) && users.includes(studentId);
}

export function isTestCheckoutEnabled(studentId, env = process.env) {
  // Keep checkout paused until a separate explicit environment change resumes it.
  if (env.MEMBERSHIP_CHECKOUT_ENABLED !== 'true') return false;
  if (env.MEMBERSHIP_TEST_CHECKOUT !== 'true') return false;
  if (!isBillingTargetAllowed(env)) return false;
  if (!isTestRazorpayConfigured(env)) return false;
  return isStudentAllowedForTestCheckout(studentId, env);
}

export function isCheckoutEnabled(studentId, env = process.env) {
  if (env.MEMBERSHIP_CHECKOUT_ENABLED !== 'true') return false;
  if (!isBillingTargetAllowed(env)) return false;
  if (isProductionBillingApproved(env) && isLiveRazorpayConfigured(env)) {
    return isStudentAllowedForTestCheckout(studentId, env);
  }
  return isTestCheckoutEnabled(studentId, env);
}

export function getBillingDiagnostics(env = process.env) {
  const stagingOrLocalTargetOk = isStagingOrLocalBillingTarget(env);
  const productionApproved = isProductionBillingApproved(env);
  const targetOk = stagingOrLocalTargetOk || productionApproved;
  const key = (env.RAZORPAY_KEY_ID ?? '').trim();
  const hasLiveKey = key.startsWith('rzp_live_');
  const testCredentialsOk = isTestRazorpayConfigured(env);
  const liveCredentialsOk = isLiveRazorpayConfigured(env);
  const credentialsOk = productionApproved ? (liveCredentialsOk || testCredentialsOk) : testCredentialsOk;
  const flagEnabled = env.MEMBERSHIP_TEST_CHECKOUT === 'true';
  const checkoutEnabled = env.MEMBERSHIP_CHECKOUT_ENABLED === 'true';
  const allowlistConfigured = testCheckoutUsers(env).length > 0;
  const allowlistRequired = testCheckoutAllowlistRequired(env);
  const liveReady = checkoutEnabled && productionApproved && liveCredentialsOk;
  const testReady = checkoutEnabled && targetOk && testCredentialsOk && flagEnabled && (!allowlistRequired || allowlistConfigured);
  const mode = liveReady ? 'live' : testReady ? 'test' : 'none';
  return {
    targetOk,
    productionApproved,
    credentialsOk,
    testCredentialsOk,
    liveCredentialsOk,
    hasLiveKey,
    flagEnabled,
    checkoutEnabled,
    allowlistConfigured,
    allowlistRequired,
    mode,
    enabled: liveReady || testReady,
  };
}
