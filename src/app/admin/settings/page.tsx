import IntroductionSettings from '@/components/experience/IntroductionSettings';
import FreeLaunchSettings from '@/components/billing/FreeLaunchSettings';
import { openAIAllowedEnvironment, provider, providerStatus } from '@/lib/ai/provider';
import { billingDiagnostics } from '@/lib/billing/server';
import { documentLimits } from '@/lib/learning/limits.mjs';

export default function AdminSettingsPage() {
  const activeProvider = provider();
  const aiStatus = providerStatus();
  const billing = billingDiagnostics();
  const limits = documentLimits();
  const settings = [
    ['Active AI provider', activeProvider === 'openai' ? 'OpenAI (Responses API)' : 'Gemini'],
    ['Active AI model', aiStatus.model],
    [
      'Live AI generation',
      aiStatus.isConfigured
        ? 'Configured & enabled'
        : activeProvider === 'openai'
          ? !openAIAllowedEnvironment()
            ? 'Blocked (staging Preview or Production target required)'
            : process.env.LOCKDIN_OPENAI_LIVE_APPROVED !== 'true'
              ? 'Disabled (awaiting live approval flag)'
              : 'API key missing'
          : 'API key missing',
    ],
    [
      'Razorpay checkout',
      billing.enabled
        ? billing.mode === 'live'
          ? billing.allowlistConfigured
            ? 'Enabled (Live Mode · allowlisted students)'
            : 'Enabled (Live Mode)'
          : billing.allowlistConfigured
            ? 'Enabled (Test Mode · allowlisted students)'
            : 'Enabled (Test Mode)'
        : !billing.targetOk
          ? process.env.NEXT_PUBLIC_SUPABASE_URL === 'https://cbspfkhtjigovxjhfrst.supabase.co'
            ? 'Disabled (set BILLING_PRODUCTION_APPROVED=true)'
            : 'Blocked (unapproved Supabase target)'
          : !billing.checkoutEnabled
            ? 'Disabled (set MEMBERSHIP_CHECKOUT_ENABLED=true)'
            : billing.hasLiveKey && !billing.productionApproved
              ? 'Blocked (live key requires BILLING_PRODUCTION_APPROVED=true)'
              : !billing.credentialsOk
                ? 'Unavailable (Razorpay credentials missing)'
                : billing.allowlistRequired && !billing.allowlistConfigured
                  ? 'Disabled (configure the staging test-account allowlist)'
                  : 'Disabled (set MEMBERSHIP_TEST_CHECKOUT=true for test keys)',
    ],
    ['Study pack free tier confirmation', process.env.STUDY_FREE_TIER_CONFIRMED === '1' ? 'Enabled' : 'Pending'],
    ['Document upload limit', `${limits.maxUploadMb} MB`],
    ['Document page limit', String(limits.maxPages)],
  ];

  return (
    <section className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">System &amp; AI Configuration</h1>
      <p className="text-sm text-[var(--text-2)]">These non-secret status indicators are read from the active server environment.</p>
      <dl className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4">
        {settings.map(([label, value]) => (
          <div key={label} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <dt className="text-[var(--text-2)]">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <FreeLaunchSettings />
      <IntroductionSettings />
    </section>
  );
}
