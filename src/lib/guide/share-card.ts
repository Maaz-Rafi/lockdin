import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getCanonicalChapterProgress } from '@/lib/learning/progress-server';
import { LearningError } from '@/lib/learning/server';

function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function generateMilestoneShareSvg(
  db: SupabaseClient,
  studentId: string,
  subjectId: string,
) {
  try {
    const { data: settings } = await db
      .from('guide_session_settings')
      .select('kill_switch_share_cards')
      .eq('singleton', true)
      .maybeSingle();
    if (settings?.kill_switch_share_cards) {
      throw new LearningError(503, 'Milestone share cards are temporarily paused.');
    }
  } catch (err) {
    if (err instanceof LearningError) throw err;
  }

  const [{ data: subject }, { summary }] = await Promise.all([
    db.from('subjects').select('id, code, name').eq('id', subjectId).maybeSingle(),
    getCanonicalChapterProgress(db, studentId, subjectId),
  ]);

  if (!subject) throw new LearningError(404, 'Subject not found.');

  const code = escapeXml(String(subject.code || 'SUBJECT'));
  const name = escapeXml(String(subject.name || 'Study Progress').slice(0, 42));
  const pct = Math.max(0, Math.min(100, summary.completionPercent));
  const chaptersLine = `${summary.completedChapters} of ${summary.totalChapters} chapters locked`;
  const readinessLine =
    summary.readinessPercent !== null
      ? `${summary.readinessPercent}% exam weightage tested`
      : 'Session momentum active';

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540" role="img" aria-label="LOCKD.IN study milestone card">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#151D25" />
      <stop offset="100%" stop-color="#202B36" />
    </linearGradient>
    <linearGradient id="barGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#6689A6" />
      <stop offset="100%" stop-color="#FF9F1C" />
    </linearGradient>
  </defs>
  <rect width="960" height="540" rx="28" fill="url(#bgGrad)" />
  <rect x="36" y="36" width="888" height="468" rx="20" fill="none" stroke="#3A4A5A" stroke-width="2" />

  <text x="72" y="96" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="700" fill="#8FB0CB" letter-spacing="2">LOCKD.IN · STUDY MILESTONE</text>
  <text x="72" y="160" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="600" fill="#FF9F1C">${code}</text>
  <text x="72" y="210" font-family="system-ui, -apple-system, sans-serif" font-size="42" font-weight="800" fill="#F4F6F8">${name}</text>

  <text x="72" y="290" font-family="system-ui, -apple-system, sans-serif" font-size="68" font-weight="800" fill="#FF9F1C">${pct}%</text>
  <text x="240" y="274" font-family="system-ui, -apple-system, sans-serif" font-size="24" font-weight="600" fill="#F4F6F8">${escapeXml(chaptersLine)}</text>
  <text x="240" y="308" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="500" fill="#9FB1C0">${escapeXml(readinessLine)}</text>

  <rect x="72" y="348" width="816" height="22" rx="11" fill="#2A3846" />
  <rect x="72" y="348" width="${Math.max(24, Math.round((816 * pct) / 100))}" height="22" rx="11" fill="url(#barGrad)" />

  <text x="72" y="456" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="600" fill="#8FB0CB">Your semester. Your study zone. Lock in.</text>
  <text x="888" y="456" text-anchor="end" font-family="monospace" font-size="16" font-weight="700" fill="#9FB1C0">LOCKD.IN · tapmi-lockd.in</text>
</svg>`;

  return {
    svg,
    filename: `${String(subject.code || 'lockdin').toLowerCase().replace(/[^a-z0-9-]/g, '-')}-milestone-lockdin.svg`,
  };
}
