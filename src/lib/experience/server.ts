import 'server-only';
import sharp from 'sharp';
import { gate } from '@/lib/rescue/server';
import { catalog, LearningError, type StudentContext } from '@/lib/learning/server';
import type { FeedbackFeature } from './shared';

export const reports = 'student_feedback';
export const screenshots = 'student-feedback-images';
export const reportFields = 'id,category,feature,title,description,page,extra_reference,reference,question_index,status,response,created_at,updated_at,has_image,revision';
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const imageBytes = 2 * 1024 * 1024;

export function choice<T extends string>(value: unknown, options: Record<T, string>): T {
  if (typeof value !== 'string' || !Object.hasOwn(options, value)) throw new LearningError(400, 'Choose a valid option.');
  return value as T;
}

export function plain(value: unknown, max: number, required = false) {
  if (typeof value !== 'string' && value != null) throw new LearningError(400, 'Enter valid text.');
  const text = (typeof value === 'string' ? value : '').trim();
  if (text.length > max || (required && !text) || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text))
    throw new LearningError(400, 'Check the text and its length.');
  return text || null;
}

const pageFeatures: Record<string, FeedbackFeature> = {
  '/vault': 'vault', '/quiz': 'quiz', '/study-companion': 'study', '/rescue-kit': 'rescue',
  '/premium': 'premium', '/my-subscription': 'premium', '/community': 'community', '/arena': 'battle',
};

export async function reportContext(context: StudentContext, input: Record<string, unknown>) {
  const candidate = plain(input.page, 100);
  const page = candidate && (Object.hasOwn(pageFeatures, candidate) || ['/dashboard','/subjects','/settings','/profile','/notifications','/leaderboard','/doubts','/toppers'].includes(candidate)) ? candidate : null;
  const feature = page ? pageFeatures[page] ?? 'website' : 'website';
  const reference = typeof input.reference === 'string' && uuid.test(input.reference) ? input.reference : null;
  const index = Number.isInteger(input.questionIndex) && Number(input.questionIndex) >= 0 && Number(input.questionIndex) < 60 ? Number(input.questionIndex) : null;
  let authorized = false;
  if (reference && feature === 'vault') {
    authorized = (await catalog(context)).resources.some(resource => resource.id === reference && resource.accessible);
  } else if (reference && feature === 'quiz' && index !== null) {
    const { data, error } = await context.db.from('quiz_arena_requests')
      .select('result').eq('student_id', context.profile.id).eq('request_id', reference).maybeSingle();
    if (error) throw error;
    authorized = Array.isArray(data?.result?.questions) && index < data.result.questions.length;
  } else if (reference && feature === 'study') {
    const { data, error } = await context.db.from('study_chat_messages')
      .select('id,study_chat_sessions!inner(user_id)').eq('study_chat_sessions.user_id', context.profile.id)
      .eq('request_id', reference).eq('role', 'assistant').maybeSingle();
    if (error) throw error;
    authorized = !!data;
  } else if (reference && feature === 'rescue') {
    const { data, error } = await context.db.from('rescue_attempts')
      .select('id').eq('student_id', context.profile.id).eq('id', reference).maybeSingle();
    if (error) throw error;
    authorized = !!data;
    if (!authorized && context.paid) {
      const subject = await context.db.from('rescue_subjects')
        .select('subject_id,subjects!inner(id)').eq('subject_id', reference).eq('enabled', true).eq('subjects.status', 'published').maybeSingle();
      if (subject.error) throw subject.error;
      if (subject.data) authorized = (await gate(context, reference)).state === 'open';
    }
  }
  return { page, feature, reference: authorized ? reference : null, question_index: authorized && feature === 'quiz' ? index : null };
}

export async function screenshotImage(request: Request) {
  const type = request.headers.get('content-type')?.split(';')[0].trim();
  if (!type || !['image/jpeg', 'image/png', 'image/webp'].includes(type)) throw new LearningError(415, 'Choose a JPEG, PNG, or WebP image.');
  const reader = request.body?.getReader();
  if (!reader) throw new LearningError(400, 'Select a screenshot.');
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const result = await reader.read();
    if (result.done) break;
    size += result.value.byteLength;
    if (size > imageBytes) {
      await reader.cancel();
      throw new LearningError(413, 'Screenshots must be 2 MB or smaller.');
    }
    chunks.push(result.value);
  }
  try {
    const image = sharp(Buffer.concat(chunks), { limitInputPixels: 16_000_000, failOn: 'error' });
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height || metadata.width > 4096 || metadata.height > 4096 ||
        (metadata.pages ?? 1) !== 1 || !['jpeg','png','webp'].includes(metadata.format ?? '') ||
        'image/' + metadata.format !== type) throw Error();
    const output = await image.rotate().webp({ quality: 82 }).toBuffer();
    if (output.byteLength > imageBytes) throw Error();
    return output;
  } catch {
    throw new LearningError(400, 'The screenshot is invalid or too large to process.');
  }
}

export function screenshotResponse(blob: Blob) {
  return new Response(blob.stream(), { headers: {
    'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  } });
}
