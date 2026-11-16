import IntroductionSettings from '@/components/experience/IntroductionSettings';
import { getGeminiStatus } from '@/lib/gemini/client';
import { documentLimits } from '@/lib/learning/limits.mjs';

export default function AdminSettingsPage() {
  const gemini = getGeminiStatus();
  const limits = documentLimits();
  const settings = [
    ['Gemini API key', gemini.isConfigured ? 'Configured' : 'Missing'],
    ['Gemini model', gemini.model],
    ['Study pack free tier confirmation', process.env.STUDY_FREE_TIER_CONFIRMED === '1' ? 'Enabled' : 'Pending'],
    ['Document upload limit', `${limits.maxUploadMb} MB`],
    ['Document page limit', String(limits.maxPages)],
  ];

  return (
    <section className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">System &amp; AI Configuration</h1>
      <p className="text-sm text-[#9B9CAA]">These values are read from the server configuration.</p>
      <dl className="divide-y divide-[#2A2C35] rounded-xl border border-[#2A2C35] bg-[#1D1F26] px-4">
        {settings.map(([label, value]) => (
          <div key={label} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <dt className="text-[#9B9CAA]">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <IntroductionSettings />
    </section>
  );
}
