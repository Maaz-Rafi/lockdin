import { body, failure, json, LearningError, mutationOrigin, rateLimit, studentContext } from '@/lib/learning/server';
import { feedbackCategories } from '@/lib/experience/shared';
import { choice, plain, reportContext, reportFields, reports, screenshotImage, screenshotResponse, screenshots, uuid } from '@/lib/experience/server';

function reportId(request: Request) {
  const id = new URL(request.url).searchParams.get('id');
  if (!id || !uuid.test(id)) throw new LearningError(400, 'Choose a valid report.');
  return id;
}

export async function GET(request: Request) {
  try {
    const { db, profile } = await studentContext();
    const query = new URL(request.url).searchParams;
    if (query.has('image')) {
      const id = reportId(request);
      const own = await db.from(reports).select('id').eq('id', id).eq('student_id', profile.id).eq('has_image', true).maybeSingle();
      if (own.error) throw own.error;
      if (!own.data) throw new LearningError(404, 'Screenshot unavailable.');
      const file = await db.storage.from(screenshots).download(id + '.webp');
      if (file.error || !file.data) throw new LearningError(404, 'Screenshot unavailable.');
      return screenshotResponse(file.data);
    }
    const page = Math.min(1000, Math.max(0, Number.parseInt(query.get('page') ?? '0', 10) || 0));
    let select = db.from(reports).select(reportFields).eq('student_id', profile.id);
    select = query.has('id') ? select.eq('id', reportId(request)) : select.range(page * 25, page * 25 + 25);
    const { data, error } = await select.order('created_at', { ascending: false }).order('id', { ascending: false });
    if (error) throw error;
    if (query.has('id') && !data.length) throw new LearningError(404, 'Report unavailable.');
    return json({ reports: data.slice(0, 25), more: data.length > 25 });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext();
    const { db, profile } = context;
    const input = await body(request, 20000);
    const { id } = input;
    if (typeof id !== 'string' || !uuid.test(id)) throw new LearningError(400, 'Invalid submission.');
    const existing = await db.from(reports).select('id,has_image').eq('id', id).eq('student_id', profile.id).maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data) return json(existing.data);

    const category = choice(input.category, feedbackCategories);
    const title = plain(input.title, 120, true);
    const description = plain(input.description, 4000, true);
    const extra_reference = plain(input.extraReference, 500);
    const reference = await reportContext(context, input);
    const result = await db.rpc('submit_student_feedback', { p_student: profile.id, p_id: id, p_category: category,
      p_title: title, p_description: description, p_extra: extra_reference, p_context: reference });
    if (result.error?.code === 'P0429') throw new LearningError(429, 'Too many reports. Try again later.');
    if (result.error?.code === '23505') throw new LearningError(409, 'This looks like a report you already submitted. Check My Reports.');
    if (result.error) throw result.error;
    return json({ ...result.data, contextAttached: !input.reference || !!reference.reference }, 201);
  } catch (error) { return failure(error); }
}

export async function PUT(request: Request) {
  try {
    mutationOrigin(request);
    const { db, profile } = await studentContext();
    const id = reportId(request);
    const own = await db.from(reports).select('id,has_image').eq('id', id).eq('student_id', profile.id).maybeSingle();
    if (own.error) throw own.error;
    if (!own.data) throw new LearningError(404, 'Report unavailable.');
    if (own.data.has_image) return json({ ok: true });
    await rateLimit(db, 'feedback-screenshot:' + profile.id, 10, 3600);
    const bytes = await screenshotImage(request);
    const bucket = db.storage.from(screenshots);
    const file = await bucket.upload(id + '.webp', bytes, { contentType: 'image/webp', upsert: false });
    if (file.error && !['409', 'Duplicate'].includes(String(file.error.statusCode ?? file.error.name))) {
      const exists = await bucket.exists(id + '.webp');
      if (exists.error || !exists.data) throw file.error;
    }
    const saved = await db.from(reports).update({ has_image: true }).eq('id', id).eq('student_id', profile.id);
    if (saved.error) throw saved.error;
    return json({ ok: true });
  } catch (error) { return failure(error); }
}
