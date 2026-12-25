import 'server-only';
import { adminContext, LearningError, studentContext } from '@/lib/learning/server';
import { tutorAccess } from './access';

/** Voice and pictures are used on the student's board and in the Admin preview, so either may ask. */
export async function tutorViewer(asAdmin: boolean) {
  if (asAdmin) {
    const { db } = await adminContext();
    return { db, who: { admin: true } as const };
  }
  const { db, profile, paid } = await studentContext();
  if (!profile.id) throw new LearningError(403, 'Approved student sign-in required.');
  return { db, who: { student: profile.id, access: await tutorAccess(db, profile.id, paid) } };
}

export const media = (data: Buffer, type: string) =>
  new Response(new Uint8Array(data), {
    headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=2592000', 'X-Content-Type-Options': 'nosniff' },
  });
