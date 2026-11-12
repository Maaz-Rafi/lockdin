import { DEMO_RESCUE_KIT } from '@/lib/demo-data';
import { studyPrompts } from '@/lib/learning/search-content';
import { catalog, failure, json, studentContext } from '@/lib/learning/server';

export async function GET(request: Request) {
  try {
    const context = await studentContext();
    const text = new URL(request.url).searchParams.get('q')?.trim().slice(0,100) ?? '';
    if (text.length < 2) return json({ results: [] });
    const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0, 8) ?? [];
    if (!words.length) return json({ results: [] });
    const [course, discussions] = await Promise.all([
      catalog(context),
      context.db.from('community_posts').select('id,kind,title').eq('status','published').is('deleted_at', null)
        .textSearch('search_vector', text, { type: 'websearch', config: 'english' }).order('created_at', { ascending: false }).limit(12),
    ]);
    if (discussions.error) throw discussions.error;
    const subjects = new Map(course.subjects.map(subject => [subject.id, subject]));
    const matches = (...fields: (string | null | undefined)[]) => {
      const haystack = fields.join(' ').toLowerCase();
      return words.every(word => haystack.includes(word));
    };
    const results = [
      ...course.subjects.filter(subject => matches(subject.name,subject.code,subject.description)).slice(0,5)
        .map(subject => ({ group:'Subjects', title:subject.name, detail:subject.code, href:`/subjects/${subject.slug}` })),
      ...course.chapters.filter(chapter => matches(chapter.name,chapter.description,subjects.get(chapter.subject_id)?.code,
        `Chapter ${chapter.display_label?.trim() || chapter.unit_number}`)).slice(0,6)
        .map(chapter => ({ group:'Chapters', title:chapter.name, detail:subjects.get(chapter.subject_id)?.name,
          href:`/subjects/${subjects.get(chapter.subject_id)?.slug}/chapters/${chapter.id}` })),
      ...course.resources.filter(file => file.accessible && matches(file.title,file.description,subjects.get(file.subject_id)?.code)).slice(0,6)
        .map(file => ({ group:'Vault', title:file.title, detail:subjects.get(file.subject_id)?.name,
          href:file.file_kind === 'link' ? `/vault?item=${encodeURIComponent(file.id)}` : `/vault?resource=${encodeURIComponent(file.id)}` })),
      ...(context.paid ? studyPrompts.filter(item => matches(item.title,item.prompt)).map(item =>
        ({ group:'Study prompts', title:item.title, detail:'Study Companion', href:`/study-companion?prompt=${item.id}` })) : []),
      ...(matches(DEMO_RESCUE_KIT.title,DEMO_RESCUE_KIT.description)
        ? [{ group:'Rescue Kit', title:DEMO_RESCUE_KIT.title, detail:undefined, href:'/rescue-kit' }] : []),
      ...(DEMO_RESCUE_KIT.items ?? []).filter(item => matches(item.title,item.content,item.item_type)).slice(0,5)
        .map(item => ({ group:'Rescue Kit', title:item.title, detail:item.item_type, href:`/rescue-kit#${item.id}` })),
      ...discussions.data.map(post => ({ group:post.kind === 'topper' ? 'Topper’s Corner' : 'Doubt Drop',
        title:post.title, detail:undefined, href:`/${post.kind === 'topper' ? 'toppers' : 'doubts'}?id=${post.id}` })),
    ];
    return json({ results });
  } catch (error) { return failure(error); }
}
