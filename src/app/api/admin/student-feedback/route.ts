import { adminContext, body, failure, json, LearningError } from '@/lib/learning/server';
import { feedbackCategories, feedbackFeatures, feedbackStatuses } from '@/lib/experience/shared';
import { choice, plain, reportFields, reports, screenshotResponse, screenshots, uuid } from '@/lib/experience/server';

const date = (value: string | null) => {
  if (value && (!/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value)) throw new LearningError(400, 'Choose a valid date.');
  return value;
};
const like = (value: string) => '%' + value.replace(/[\\%_]/g, '\\$&') + '%';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const query = new URL(request.url).searchParams;
    const id = query.get('id');
    if (id) {
      if (!uuid.test(id)) throw new LearningError(400, 'Choose a valid report.');
      const report = await db.from(reports).select(reportFields + ',student_id,profiles(full_name,nickname)').eq('id', id).maybeSingle();
      if (report.error) throw report.error;
      if (!report.data) throw new LearningError(404, 'Report unavailable.');
      if (query.has('image')) {
        const file = await db.storage.from(screenshots).download(id + '.webp');
        if (file.error || !file.data) throw new LearningError(404, 'Screenshot unavailable.');
        return screenshotResponse(file.data);
      }
      const history = await db.from('student_feedback_changes').select('id,actor,status,note,resolution,response,created_at')
        .eq('report_id', id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100);
      if (history.error) throw history.error;
      return json({ report: report.data, history: history.data });
    }
    const page = Math.min(1000, Math.max(0, Number.parseInt(query.get('page') ?? '0', 10) || 0));
    const student = plain(query.get('student'), 120);
    let select = db.from(reports).select('id,student_id,title,category,feature,status,created_at,updated_at,profiles!inner(full_name,nickname)');
    const category = query.get('category'), status = query.get('status'), feature = query.get('feature');
    const title = plain(query.get('search'), 120);
    const from = date(query.get('from')), to = date(query.get('to'));
    if (from && to && from > to) throw new LearningError(400, 'The start date must be before the end date.');
    if (category) select = select.eq('category', choice(category, feedbackCategories));
    if (status) select = select.eq('status', choice(status, feedbackStatuses));
    if (feature) select = select.eq('feature', choice(feature, feedbackFeatures));
    if (title) select = select.ilike('title', like(title));
    if (student) select = uuid.test(student) ? select.eq('student_id', student) : select.ilike('profiles.full_name', like(student));
    if (from) select = select.gte('created_at', from + 'T00:00:00+05:30');
    if (to) select = select.lte('created_at', to + 'T23:59:59.999999+05:30');
    const [result, counts] = await Promise.all([
      select.order('created_at', { ascending: false }).order('id', { ascending: false }).range(page * 25, page * 25 + 25),
      page === 0 ? db.rpc('student_feedback_counts') : Promise.resolve({ data: null, error: null }),
    ]);
    if (result.error || counts.error) throw result.error ?? counts.error;
    return json({ reports: result.data.slice(0, 25), more: result.data.length > 25, counts: counts.data });
  } catch (error) { return failure(error); }
}

export async function PATCH(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = await body(request, 24000);
    if (typeof input.id !== 'string' || !uuid.test(input.id) || !Number.isInteger(input.revision) || Number(input.revision) < 0)
      throw new LearningError(400, 'Choose a valid report revision.');
    const status = choice(input.status, feedbackStatuses);
    const response = plain(input.response, 2000);
    if (response && status !== 'resolved' && status !== 'closed') throw new LearningError(400, 'Resolve or close the report before sending a response.');
    const result = await db.rpc('update_student_feedback', { p_id: input.id, p_revision: input.revision, p_actor: actor, p_status: status,
      p_note: plain(input.note, 2000), p_resolution: plain(input.resolution, 2000), p_response: response });
    if (result.error) throw result.error;
    if (!result.data) throw new LearningError(409, 'This report changed. Reopen it before saving again.');
    return json({ ok: true });
  } catch (error) { return failure(error); }
}
