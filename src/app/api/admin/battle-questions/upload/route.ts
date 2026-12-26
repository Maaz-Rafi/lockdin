import { oneOf, sha256, uuid, value } from '@/lib/hub/server';
import {
  normalizeImportedQuestions,
  stemFingerprint,
} from '@/lib/learning/question-import-helpers.mjs';
import { parseUploadedQuestionFile } from '@/lib/learning/question-import';
import {
  adminContext,
  audit,
  body,
  failure,
  json,
  LearningError,
  mutationOrigin,
} from '@/lib/learning/server';

export const maxDuration = 120;

async function resolveScope(
  db: Awaited<ReturnType<typeof adminContext>>['db'],
  subjectId: string,
  chapterId: string,
) {
  const [subjectRes, chapterRes] = await Promise.all([
    db.from('subjects').select('id,name').eq('id', subjectId).maybeSingle(),
    db
      .from('units')
      .select('id,name,subject_id')
      .eq('id', chapterId)
      .eq('subject_id', subjectId)
      .maybeSingle(),
  ]);
  const subject = value(subjectRes);
  const chapter = value(chapterRes);
  if (!subject || !chapter) {
    throw new LearningError(404, 'Choose a valid subject and chapter.');
  }
  return { subject, chapter };
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const { db, actor } = await adminContext(request);
    const contentType = request.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        throw new LearningError(400, 'Could not read uploaded form data. Ensure the file is under 4 MB.');
      }
      const subjectId = uuid(form.get('subjectId'), 'subject');
      const chapterId = uuid(form.get('chapterId'), 'chapter');
      const difficulty = oneOf(
        form.get('difficulty'),
        ['easy', 'medium', 'hard'],
        'difficulty',
      );
      const file = form.get('file');
      if (!(file instanceof File)) {
        throw new LearningError(400, 'Choose a .docx or .pdf question file.');
      }
      const rawStart = Number(form.get('batchStart') ?? 1);
      const rawSize = Number(form.get('batchSize') ?? 25);
      const batchStart = Number.isFinite(rawStart) && rawStart >= 1 ? Math.floor(rawStart) : 1;
      const batchSize = Number.isFinite(rawSize) && rawSize >= 5 ? Math.min(30, Math.floor(rawSize)) : 25;

      const { subject, chapter } = await resolveScope(db, subjectId, chapterId);
      const parsed = await parseUploadedQuestionFile(
        db,
        file,
        {
          subjectName: subject.name,
          chapterName: chapter.name,
          difficulty,
          batchStart,
          batchSize,
        },
        request.signal,
      );

      return json({
        ...parsed,
        fileName: file.name,
        subjectId,
        chapterId,
        difficulty,
      });
    }

    const input = await body(request, 512_000);
    const subjectId = uuid(input.subjectId, 'subject');
    const chapterId = uuid(input.chapterId, 'chapter');
    const difficulty = oneOf(
      input.difficulty,
      ['easy', 'medium', 'hard'],
      'difficulty',
    );
    const fileName =
      typeof input.fileName === 'string' && input.fileName.trim()
        ? input.fileName.trim().slice(0, 180)
        : 'uploaded-questions';
    const replaceExisting = input.replaceExisting === true;

    await resolveScope(db, subjectId, chapterId);

    const normalized = normalizeImportedQuestions(input.questions);
    if (!normalized.questions.length) {
      throw new LearningError(400, 'No valid questions were provided to save.');
    }

    if (replaceExisting) {
      const retireRes = await db
        .from('battle_bank')
        .update({ status: 'retired', reviewed_by: actor, reviewed_at: new Date().toISOString() })
        .eq('subject_id', subjectId)
        .eq('chapter_id', chapterId)
        .eq('difficulty', difficulty)
        .eq('status', 'approved')
        .contains('source', { kind: 'uploaded-bank' });
      if (retireRes.error) throw new LearningError(503, 'Could not replace existing questions. Please retry.');
    }

    const fingerprints = [
      ...new Set(normalized.questions.map((item) => sha256(stemFingerprint(item.question)))),
    ];
    const approvedStems = new Set<string>();
    for (let i = 0; i < fingerprints.length; i += 150) {
      const slice = fingerprints.slice(i, i + 150);
      const existingApproved = value(
        await db
          .from('battle_bank')
          .select('fingerprint')
          .eq('subject_id', subjectId)
          .eq('status', 'approved')
          .in('fingerprint', slice),
      );
      for (const row of existingApproved ?? []) {
        approvedStems.add(row.fingerprint);
      }
    }

    const nowIso = new Date().toISOString();
    const candidates: Array<{
      subject_id: string;
      chapter_id: string;
      topic_id: null;
      difficulty: 'easy' | 'medium' | 'hard';
      question: string;
      options: string[];
      correct: number;
      explanation: string;
      source: Record<string, unknown>;
      evidence_excerpt: string;
      fingerprint: string;
      status: 'approved';
      reviewed_by: string;
      reviewed_at: string;
    }> = [];
    let skippedDuplicates = 0;

    for (const item of normalized.questions) {
      const fp = sha256(stemFingerprint(item.question));
      if (approvedStems.has(fp)) {
        skippedDuplicates += 1;
        continue;
      }
      approvedStems.add(fp);
      candidates.push({
        subject_id: subjectId,
        chapter_id: chapterId,
        topic_id: null,
        difficulty,
        question: item.question,
        options: item.options,
        correct: item.correct,
        explanation: item.explanation,
        source: {
          id: 'uploaded-bank',
          kind: 'uploaded-bank',
          title: fileName,
          chapter: chapterId,
          version: null,
          page: null,
        },
        evidence_excerpt: '',
        fingerprint: fp,
        status: 'approved',
        reviewed_by: actor,
        reviewed_at: nowIso,
      });
    }

    let insertedCount = 0;
    for (let i = 0; i < candidates.length; i += 100) {
      const batch = candidates.slice(i, i + 100);
      const saved = value(
        await db
          .from('battle_bank')
          .upsert(batch, { onConflict: 'subject_id,difficulty,fingerprint' })
          .select('id'),
      );
      insertedCount += saved?.length ?? 0;
    }

    const countRes = await db
      .from('battle_bank')
      .select('id', { count: 'exact', head: true })
      .eq('subject_id', subjectId)
      .eq('chapter_id', chapterId)
      .eq('difficulty', difficulty)
      .eq('status', 'approved');
    if (countRes.error) throw new LearningError(503, 'Questions were saved, but the updated count could not be read.');

    await audit(db, actor, 'upload-question-bank', 'battle_bank', chapterId);

    return json({
      insertedCount,
      skippedDuplicates,
      totalApprovedForScope: countRes.count ?? insertedCount,
    });
  } catch (error) {
    return failure(error);
  }
}
