import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getStudentAIAvailability } from '@/lib/ai/gateway';
import { logActivity } from '@/lib/learning/activity-log';
import { getEffectiveStudentSemester } from '@/lib/learning/semester-scope';
import { runHybridGuideJson } from './hybrid-ai';

export interface ApprovedMemoryAid {
  id: string;
  subject_id: string;
  unit_id: string | null;
  topic_id: string | null;
  title: string;
  aid_type: string;
  mnemonic: string;
  explanation: string;
  formula_cue: string;
  source_label: string;
  is_featured: boolean;
  subject_name?: string;
  subject_code?: string;
}

export async function listApprovedMemoryAidsForStudent(
  db: SupabaseClient,
  profile: { id: string; semester: number },
  filters?: { subjectId?: string | null; unitId?: string | null; query?: string | null; limit?: number },
): Promise<{
  semesterNumber: number;
  semesterName: string | null;
  subjects: Array<{ id: string; name: string; code: string }>;
  items: ApprovedMemoryAid[];
}> {
  const effectiveSem = await getEffectiveStudentSemester(db, profile);
  const { data: subjectRows } = await db
    .from('subjects')
    .select('id, name, code, semester')
    .eq('status', 'published')
    .order('code', { ascending: true });

  const allowedSubjects = (subjectRows ?? []).filter((s) =>
    effectiveSem.allowedSubjectIds.size > 0
      ? effectiveSem.allowedSubjectIds.has(s.id)
      : !s.semester || s.semester === effectiveSem.semesterNumber,
  );
  const subjectIds = allowedSubjects.map((s) => s.id);
  const subjectMap = new Map(allowedSubjects.map((s) => [s.id, s]));

  if (!subjectIds.length) {
    return {
      semesterNumber: effectiveSem.semesterNumber,
      semesterName: effectiveSem.semesterName,
      subjects: [],
      items: [],
    };
  }

  let q = db
    .from('memory_aids')
    .select('id, subject_id, unit_id, topic_id, title, aid_type, mnemonic, explanation, formula_cue, source_label, is_featured')
    .eq('status', 'approved')
    .in('subject_id', subjectIds)
    .order('is_featured', { ascending: false })
    .order('updated_at', { ascending: false })
    .limit(filters?.limit ?? 40);

  if (filters?.subjectId && subjectIds.includes(filters.subjectId)) {
    q = q.eq('subject_id', filters.subjectId);
  }
  if (filters?.unitId) {
    q = q.eq('unit_id', filters.unitId);
  }

  const { data: rows } = await q;
  const search = String(filters?.query || '').trim().toLowerCase();
  const items: ApprovedMemoryAid[] = (rows ?? [])
    .filter((r) => {
      if (!search) return true;
      const sub = subjectMap.get(String(r.subject_id));
      const hay = `${r.title} ${r.mnemonic} ${r.explanation} ${r.formula_cue} ${sub?.name || ''} ${sub?.code || ''}`.toLowerCase();
      return hay.includes(search);
    })
    .map((r) => {
      const sub = subjectMap.get(String(r.subject_id));
      return {
        ...(r as ApprovedMemoryAid),
        subject_name: sub?.name,
        subject_code: sub?.code,
      };
    });

  return {
    semesterNumber: effectiveSem.semesterNumber,
    semesterName: effectiveSem.semesterName,
    subjects: allowedSubjects.map((s) => ({ id: s.id, name: s.name, code: s.code })),
    items,
  };
}

export async function generatePersonalMemoryAid(params: {
  db: SupabaseClient;
  studentId: string;
  subjectName: string;
  topicTitle: string;
  conceptSummary?: string;
}): Promise<{ mnemonic: string; explanation: string; formulaCue: string; aiUsed: boolean }> {
  const aiStatus = await getStudentAIAvailability(params.db, params.studentId);
  const apiKey = process.env.OPENAI_API_KEY?.trim();

  const fallback = {
    mnemonic: `D → C → F → B (${params.topicTitle})`,
    explanation: `Anchor every exam answer on ${params.topicTitle} cleanly: **D**efine the concept → state the **C**ondition/assumption → write the **F**ormula → apply to a **B**usiness example.`,
    formulaCue: `Check ${params.topicTitle} formula inside your chapter slides.`,
    aiUsed: false,
  };

  const hasAnyKey = Boolean(process.env.OPENAI_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim());
  if (!aiStatus.enabled || !hasAnyKey) return fallback;

  try {
    const res = await runHybridGuideJson<{ mnemonic?: string; explanation?: string; formulaCue?: string }>({
      db: params.db,
      studentId: params.studentId,
      feature: 'guide_mode',
      task: 'flashcards',
      preferredTier: 'lite',
      instructions:
        'You create sticky, accurate memory tricks (acronyms, rhymes, visual hooks) for first-year TAPMI BBA students. Return ONLY JSON: {"mnemonic": string, "explanation": string, "formulaCue": string}. "mnemonic" is the trick itself. "explanation" explains it fully in 5 to 10 sentences: what each part of the trick stands for, what each of those ideas means in simple words, and how to use it in an exam answer. "formulaCue" says when and how to use the formula, with every symbol named, or is empty. Never sacrifice accuracy.',
      input: `Subject: ${params.subjectName}\nConcept: ${params.topicTitle}\nContext: ${params.conceptSummary || 'Core syllabus concept'}`,
      maxOutputTokens: 2500,
      timeoutMs: 40000,
    });
    if (!res?.data?.mnemonic) return fallback;

    await logActivity(params.db, {
      userId: params.studentId,
      feature: 'guide_mode',
      action: 'memory_lab:generate',
      status: 'completed',
      summary: `Generated memory trick for ${params.topicTitle}`.slice(0, 120),
      metadata: { tokens: res.totalTokens, provider: res.provider, model: res.model },
    });

    return {
      mnemonic: String(res.data.mnemonic).slice(0, 500),
      explanation: String(res.data.explanation || fallback.explanation).slice(0, 5000),
      formulaCue: String(res.data.formulaCue || '').slice(0, 1200),
      aiUsed: true,
    };
  } catch {
    return fallback;
  }
}
