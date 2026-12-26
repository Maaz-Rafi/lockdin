import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';
import { oneOf, uuid, value } from '@/lib/hub/server';
import { battleFields, criteria, proposeBattleQuestions } from '@/lib/learning/battles';
import { deleteBattleQuestionsCascade } from '@/lib/learning/cascade-delete';

export const maxDuration = 165;

/** The subjects of the semester Admin is working in. Null means every subject. */
const semesterSubjects = (raw: unknown) =>
  typeof raw === 'string' && raw ? raw.split(',').slice(0, 100).map((id) => uuid(id, 'subject')) : null;

function parseFilters(params: URLSearchParams) {
  const rawStatus = params.get('status') || '';
  const status = rawStatus ? oneOf(rawStatus, ['draft', 'approved', 'retired'], 'status') : null;
  const rawSubject = params.get('subjectId') || '';
  const subjectId = rawSubject ? uuid(rawSubject, 'subject') : null;
  const rawChapter = params.get('chapterId') || '';
  const chapterId = rawChapter ? uuid(rawChapter, 'chapter') : null;
  const rawDifficulty = params.get('difficulty') || '';
  const difficulty = rawDifficulty
    ? oneOf(rawDifficulty, ['easy', 'medium', 'hard'], 'difficulty')
    : null;
  const q = (params.get('q') || '').trim().slice(0, 120);
  const rawPage = Number(params.get('page') ?? 1);
  const rawPageSize = Number(params.get('pageSize') ?? 25);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const pageSize = Number.isFinite(rawPageSize)
    ? Math.min(50, Math.max(10, Math.floor(rawPageSize)))
    : 25;
  return { status, subjectId, within: semesterSubjects(params.get('subjectIds')), chapterId, difficulty, q, page, pageSize };
}

function escapeLike(term: string) {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}

async function loadAllCoverage(db: Awaited<ReturnType<typeof adminContext>>['db']) {
  const coverage: Record<string, { easy: number; medium: number; hard: number }> = {};
  let totalApproved = 0;
  for (let offset = 0; offset < 60_000; offset += 1000) {
    const rows =
      value(
        await db
          .from('battle_bank')
          .select('chapter_id,difficulty')
          .eq('status', 'approved')
          .order('id', { ascending: true })
          .range(offset, offset + 999),
      ) ?? [];
    for (const row of rows) {
      totalApproved += 1;
      const entry = (coverage[row.chapter_id] ??= { easy: 0, medium: 0, hard: 0 });
      if (row.difficulty === 'easy' || row.difficulty === 'medium' || row.difficulty === 'hard') {
        entry[row.difficulty as 'easy' | 'medium' | 'hard'] += 1;
      }
    }
    if (rows.length < 1000) break;
  }
  return { coverage, totalApproved };
}

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const params = new URL(request.url).searchParams;
    if (params.has('rooms')) {
      return json({
        rooms: value(
          await db
            .from('ranked_battles')
            .select(
              'id,status,visibility,timer,difficulty,question_count,host_score,guest_score,created_at,subjects(name)',
            )
            .order('created_at', { ascending: false })
            .limit(100),
        ),
      });
    }

    const { status, subjectId, within, chapterId, difficulty, q, page, pageSize } = parseFilters(params);
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = db
      .from('battle_bank')
      .select(battleFields, { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (status) query = query.eq('status', status);
    if (subjectId) query = query.eq('subject_id', subjectId);
    else if (within) query = query.in('subject_id', within);
    if (chapterId) query = query.eq('chapter_id', chapterId);
    if (difficulty) query = query.eq('difficulty', difficulty);
    if (q) query = query.ilike('question', `%${escapeLike(q)}%`);

    const [bankRes, reportsRes, subjectsRes, chaptersRes, topicsRes, coverageData] =
      await Promise.all([
        query,
        db
          .from('ranked_battle_reports')
          .select('battle_id,round,reason,created_at')
          .order('created_at', { ascending: false })
          .limit(50),
        db.from('subjects').select('id,name,semester').eq('status', 'published').order('sort_order'),
        db.from('units').select('id,name,subject_id').eq('status', 'published').order('sort_order'),
        db
          .from('topics')
          .select('id,name,unit_id')
          .eq('status', 'published')
          .eq('chapter_coverage', false)
          .order('sort_order'),
        loadAllCoverage(db),
      ]);

    if (bankRes.error) {
      throw new LearningError(503, 'Question bank could not be loaded.');
    }

    const reportRows = value(reportsRes) ?? [];
    const ids = [...new Set(reportRows.map((row) => row.battle_id))];
    const snapshots = ids.length
      ? (value(
          await db
            .from('ranked_battle_questions')
            .select('battle_id,round,question_id,snapshot')
            .in('battle_id', ids),
        ) ?? [])
      : [];

    const totalMatching = bankRes.count ?? bankRes.data?.length ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalMatching / pageSize));

    return json({
      bank: bankRes.data ?? [],
      totalMatching,
      totalApproved: coverageData.totalApproved,
      page,
      pageSize,
      totalPages,
      reports: reportRows.map((row) => ({
        ...row,
        question: snapshots.find(
          (question) => question.battle_id === row.battle_id && question.round === row.round,
        ),
      })),
      subjects: value(subjectsRes) ?? [],
      chapters: value(chaptersRes) ?? [],
      topics: value(topicsRes) ?? [],
      coverage: coverageData.coverage,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = await body(request, 8000);
    const action = oneOf(
      input.action,
      ['generate', 'approve', 'retire', 'delete', 'delete-scope'],
      'review action',
    );
    if (action === 'generate') {
      return json(await proposeBattleQuestions(db, criteria(input), actor, request.signal));
    }
    if (action === 'delete') {
      const id = uuid(input.id, 'question');
      if (input.confirmed !== true) {
        throw new LearningError(400, 'Confirm permanent deletion before removing this question.');
      }
      await deleteBattleQuestionsCascade(db, [id]);
      await audit(db, actor, 'delete-question', 'battle_bank', id);
      return json({ id, deletedCount: 1 });
    }
    if (action === 'delete-scope') {
      if (input.confirmed !== true) {
        throw new LearningError(400, 'Confirm permanent deletion before removing filtered questions.');
      }
      const status = input.status
        ? oneOf(input.status, ['draft', 'approved', 'retired'], 'status')
        : null;
      const subjectId = input.subjectId ? uuid(input.subjectId, 'subject') : null;
      // Deletes exactly what the list shows: never questions of another semester.
      const within = semesterSubjects(input.subjectIds);
      const chapterId = input.chapterId ? uuid(input.chapterId, 'chapter') : null;
      const difficulty = input.difficulty
        ? oneOf(input.difficulty, ['easy', 'medium', 'hard'], 'difficulty')
        : null;
      const q = typeof input.q === 'string' ? input.q.trim().slice(0, 120) : '';
      if (!subjectId && !chapterId && !difficulty && !status && !q) {
        throw new LearningError(
          400,
          'Select at least one filter (subject, chapter, difficulty, status, or search) before bulk deleting.',
        );
      }

      const matchedIds: string[] = [];
      for (let offset = 0; offset < 60_000; offset += 1000) {
        let query = db
          .from('battle_bank')
          .select('id')
          .order('id', { ascending: true })
          .range(offset, offset + 999);
        if (status) query = query.eq('status', status);
        if (subjectId) query = query.eq('subject_id', subjectId);
        else if (within) query = query.in('subject_id', within);
        if (chapterId) query = query.eq('chapter_id', chapterId);
        if (difficulty) query = query.eq('difficulty', difficulty);
        if (q) query = query.ilike('question', `%${escapeLike(q)}%`);
        const batch = value(await query) ?? [];
        for (const row of batch) matchedIds.push(row.id);
        if (batch.length < 1000) break;
      }

      if (!matchedIds.length) {
        return json({ deletedCount: 0 });
      }
      await deleteBattleQuestionsCascade(db, matchedIds);
      await audit(
        db,
        actor,
        'bulk-delete-questions',
        'battle_bank',
        chapterId || subjectId || status || 'filtered',
      );
      return json({ deletedCount: matchedIds.length });
    }

    const id = uuid(input.id, 'question');
    const result = value(await db.rpc('review_battle_question', { p_id: id, p_action: action, p_actor: actor }));
    if (!result) throw new LearningError(409, 'The question or its source changed. Refresh the question bank.');
    return json({ id });
  } catch (error) {
    return failure(error);
  }
}
