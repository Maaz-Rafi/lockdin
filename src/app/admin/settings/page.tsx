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
      'Razorpay Test Mode checkout',
      billing.enabled
        ? billing.allowlistConfigured
          ? 'Enabled (staging test allowlist)'
          : 'Enabled (staging Test Mode)'
        : billing.targetOk && billing.credentialsOk && billing.flagEnabled && !billing.checkoutEnabled
          ? 'Paused (separate re-enable flag is off)'
        : billing.targetOk && billing.credentialsOk && billing.flagEnabled && billing.allowlistRequired && !billing.allowlistConfigured
          ? 'Disabled (configure the staging test-account allowlist)'
        : billing.hasLiveKey
          ? 'Blocked (live key rejected in staging)'
          : !billing.targetOk
            ? 'Blocked (non-staging Supabase target)'
            : !billing.credentialsOk
              ? 'Unavailable (test credentials missing)'
              : 'Disabled (staging checkout flags are off)',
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
