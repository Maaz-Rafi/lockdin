import { openSession } from '@/lib/auth/door';
import { passwordProblem } from '@/lib/auth/college.mjs';
import { body, failure, json, LearningError, mutationOrigin, rateLimit, studentContext } from '@/lib/learning/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const FRESH_MS = 60 * 60 * 1000;

/** Sets or changes the password. Only soon after logging in, so a phone left open cannot be used to take the account. */
export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const { db, profile } = await studentContext();
    const input = await body(request, 2048);
    if (!profile.college_verified_at) throw new LearningError(409, 'Verify your college email first.');
    const wrong = passwordProblem(input.password, profile.email);
    if (wrong) throw new LearningError(400, wrong);
    await rateLimit(db, `door:set-password:${profile.id}`, 5, 3600);
    const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser();
    if (!user?.last_sign_in_at || Date.now() - Date.parse(user.last_sign_in_at) > FRESH_MS)
      throw new LearningError(403, 'For your safety, log out, log in again with a link, then set the password within an hour.', 'OLD_LOGIN');
    const { error } = await db.auth.admin.updateUserById(user.id, { password: input.password as string });
    if (error) throw new LearningError(503, 'The password could not be saved. Please try again.');
    // A new password signs out every device, so this one gets a new session.
    await openSession(db, user.email ?? profile.email);
    return json({ saved: true });
  } catch (error) {
    return failure(error);
  }
}
