import { adminContext, failure, json, LearningError } from '@/lib/learning/server';
import { checked, deliverFile } from '@/lib/rescue/server';
import { emptyContent, type Content, type Paper } from '@/lib/rescue/types';
import { id, int, invalid, studentPaper } from '@/lib/rescue/validation';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const params = new URL(request.url).searchParams;
    const version = params.get('version');
    if (version !== 'draft' && version !== 'published') invalid('Choose a preview version.');

    const subjects = checked(await db.from('subjects').select('id,name,code,slug')
      .eq('status', 'published').order('sort_order').order('name')) ?? [];
    const selected = params.get('subject');
    if (!selected && !params.has('file')) return json({ subjects, status: { state: 'unknown' } });
    const subject = id(selected);
    if (!subjects.some(item => item.id === subject)) throw new LearningError(404, 'Subject unavailable.');

    const config = checked(await db.from('rescue_subjects').select('draft,published,enabled,opens_at,closes_at')
      .eq('subject_id', subject).maybeSingle());
    const saved = config?.[version as 'draft' | 'published'] as Content | null | undefined;
    const content = { ...emptyContent, ...saved };
    const fileIds = [content.audio, content.pack, ...content.quizzes.map(quiz => quiz.file)].filter(Boolean);
    const files = fileIds.length ? checked(await db.from('rescue_files').select('*')
      .eq('subject_id', subject).eq('verified', true).in('id', fileIds)) ?? [] : [];

    const quizFile = (file: string) => files.find(item => item.id === file && item.purpose === 'quiz');
    if (params.has('file')) {
      const fileId = id(params.get('file'));
      const quiz = content.quizzes.find(item => item.file === fileId);
      const file = quiz ? quizFile(fileId) : files.find(item => item.id === fileId &&
        (item.purpose === 'pack' && content.pack === fileId || item.purpose === 'audio' && content.audio === fileId));
      if (!file) throw new LearningError(404, 'Preview file unavailable.');
      if (params.has('page')) {
        const page = int(Number(params.get('page')), 1, 40);
        if (!quiz || file.render_state !== 'ready' || page > file.page_count) {
          throw new LearningError(404, 'Preview page unavailable.');
        }
        return deliverFile(db, { ...file, mime: 'image/jpeg', path: `${file.id}/${file.render_lease}/${page}.jpg` }, request, false);
      }
      if (quiz && !quiz.download) throw new LearningError(404, 'Original unavailable.');
      return deliverFile(db, file, request, Boolean(quiz) || file.purpose === 'pack');
    }

    const [settingsResult, chaptersResult, notesResult, papersResult] = await Promise.all([
      db.from('rescue_settings').select('enabled,override,opens_at,closes_at,show_countdown').single(),
      db.from('units').select('id,name,unit_number,display_label').eq('subject_id', subject).eq('status', 'published').order('sort_order'),
      content.notes.length ? db.from('resources').select('id,title,unit_id').eq('subject_id', subject)
        .eq('category', 'short_written').eq('status', 'published').in('id', content.notes) : { data: [], error: null },
      db.from('rescue_papers').select('id,draft,active:rescue_versions!rescue_papers_active_version_fkey(definition)')
        .eq('subject_id', subject).eq('archived', false).order('updated_at', { ascending: false }),
    ]);
    const settings = checked(settingsResult);
    if (!settings) throw new LearningError(503, 'Rescue Kit settings could not load.');
    const chapters = (checked(chaptersResult) ?? []).filter(chapter => !content.hiddenChapters.includes(chapter.id));
    const notes = (checked(notesResult) ?? []).filter(note => chapters.some(chapter => chapter.id === note.unit_id));
    const papers = (checked(papersResult) ?? []).flatMap(row => {
      const active = row.active as unknown as { definition: Paper } | null;
      const paper = (version === 'draft' ? row.draft : active?.definition) as Paper | null;
      if (!paper) return [];
      const { sections, ...summary } = studentPaper(paper);
      return [{ ...summary, id: row.id, sections: sections.map(section => ({ ...section,
        questions: section.questions.map(({ id, text, marks }) => ({ id, text, marks })) })) }];
    });

    const now = Date.now();
    const globalSchedule = settings.override === 'schedule';
    const opens = Math.max(...[globalSchedule ? settings.opens_at : null, config?.opens_at]
      .flatMap(date => date ? [Date.parse(date)] : []));
    const closes = Math.min(...[globalSchedule ? settings.closes_at : null, config?.closes_at]
      .flatMap(date => date ? [Date.parse(date)] : []));
    const state = !settings.enabled || settings.override === 'closed' || !config?.enabled ? 'disabled'
      : now >= closes ? 'closed' : now < opens ? settings.show_countdown ? 'scheduled' : 'hidden' : 'open';
    return json({ subjects, status: { state, opensAt: state === 'scheduled' ? new Date(opens).toISOString() : null },
      chapters, notes, papers, content: saved ? { ...content, notes: undefined,
        pack: files.some(file => file.id === content.pack && file.purpose === 'pack') ? content.pack : '',
        audio: files.some(file => file.id === content.audio && file.purpose === 'audio') ? content.audio : '',
        quizzes: content.quizzes.map(quiz => {
          const file = quizFile(quiz.file);
          return { ...quiz, download: quiz.download && Boolean(file), renderState: file?.render_state ?? 'Unavailable',
            pageCount: file?.render_state === 'ready' ? file.page_count : 0 };
        }) } : null });
  } catch (error) {
    return failure(error);
  }
}
