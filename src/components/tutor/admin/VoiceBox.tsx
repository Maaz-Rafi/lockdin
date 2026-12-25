'use client';

import { useState } from 'react';
import { LoaderCircle, Volume2 } from 'lucide-react';
import { adminTutor, box, button, problem, rupees, type Overview } from './api';

const lakh = (chars: number) => `${(chars / 100000).toFixed(chars && chars < 100000 ? 2 : 1)} lakh`;
const day = (value: string) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
const VOICES = { google: 'Google voice', puck: 'DeepInfra voice' } as const;

/** Both voices at a glance: how much is left, what to do before one runs out, and a real test of each. */
export function VoiceBox({ voices }: { voices: Overview['voices'] }) {
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState<{ voice: keyof typeof VOICES; ok: boolean; note: string } | null>(null);
  const { google, puck, usage } = voices;
  const used = usage.chapterChars + usage.doubtChars;
  const share = usage.limit ? used / usage.limit : 1;
  const left = usage.creditUsd - usage.puckUsdEver;
  const lowCredit = puck.ready && usage.creditUsd > 0 && left < usage.creditUsd * 0.2;

  const test = async (voice: keyof typeof VOICES) => {
    // The player has to be started inside the tap, or phones stay silent.
    const player = new Audio();
    setBusy(voice);
    setResult(null);
    try {
      const reply = await adminTutor<{ ok: boolean; note: string; audio?: string }>('', { action: 'test-voice', voice });
      setResult({ voice, ok: reply.ok, note: reply.note });
      if (reply.audio) {
        player.src = reply.audio;
        await player.play().catch(() => {});
      }
    } catch (reason) {
      setResult({ voice, ok: false, note: problem(reason) });
    } finally {
      setBusy('');
    }
  };

  const warnings = [
    !google.ready && !puck.ready && 'Lockie has no voice yet, so students see captions only. Add GOOGLE_TTS_API_KEY or DEEPINFRA_API_KEY to the server settings file.',
    google.ready && share >= 0.7 && (puck.ready
      ? `Google is ${Math.min(100, Math.round(share * 100))}% used. DeepInfra takes over when it runs out, so make sure it has credit.`
      : `Google is ${Math.min(100, Math.round(share * 100))}% used. After that, new lines are captions only until ${day(usage.resetAt)}. Add DeepInfra to keep the voice on.`),
    lowCredit && `DeepInfra has about $${Math.max(0, left).toFixed(2)} left. Top it up, then add the amount in AI Management.`,
    google.note && `Google: last problem was "${google.note}"`,
    puck.note && `DeepInfra: last problem was "${puck.note}"`,
  ].filter(Boolean) as string[];

  return (
    <section className={`${box} space-y-3`} aria-labelledby="voice-title">
      <h2 id="voice-title" className="text-lg font-semibold">Lockie’s voice</h2>
      {warnings.map((text) => <p key={text} className="rounded-lg bg-[var(--accent-soft)] p-3 text-sm text-[var(--on-accent-soft)]">{text}</p>)}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <p className="text-sm font-medium">1. Google voice (Indian English, free) {google.ready ? '' : '· not set up'}</p>
          <div className="flex h-2 overflow-hidden rounded-full bg-[var(--surface-2)]" role="img" aria-label={`${lakh(used)} of ${lakh(usage.limit)} characters used this month`}>
            <div className="h-full bg-[var(--accent)]" style={{ width: `${usage.limit ? (usage.chapterChars / usage.limit) * 100 : 0}%` }} />
            <div className="h-full bg-[var(--info,var(--text-2))]" style={{ width: `${usage.limit ? (usage.doubtChars / usage.limit) * 100 : 0}%` }} />
          </div>
          <p className="text-sm text-[var(--text-2)]">
            {lakh(used)} of {lakh(usage.limit)} characters used: chapters {lakh(usage.chapterChars)}, doubts {lakh(usage.doubtChars)} (doubts stop at {lakh(usage.doubtLimit)}). Starts again on {day(usage.resetAt)}.
          </p>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">2. DeepInfra voice (backup, prepaid) {puck.ready ? '' : '· not set up'}</p>
          <p className="text-sm text-[var(--text-2)]">
            {rupees(usage.puckInr)} used this month.{usage.creditUsd > 0 ? ` About $${Math.max(0, left).toFixed(2)} of $${usage.creditUsd} left.` : ' Enter your credit in AI Management to get a warning before it runs out.'}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(['google', 'puck'] as const).map((voice) => (
          <button key={voice} type="button" className={button} disabled={Boolean(busy)} onClick={() => void test(voice)}>
            {busy === voice ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />} Test {VOICES[voice]}
          </button>
        ))}
        <p role="status" className="text-sm">
          {result && <span className={result.ok ? 'text-[var(--success-text)]' : 'text-[var(--danger-text)]'}>{VOICES[result.voice]}: {result.note}</span>}
        </p>
      </div>
    </section>
  );
}
