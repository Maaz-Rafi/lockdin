import { failure, json, studentContext } from '@/lib/learning/server';

export async function GET(request: Request) {
  try {
    const { db, profile } = await studentContext();
    const board = new URL(request.url).searchParams.get('leaderboard') === '1';
    const [total, ranking] = await Promise.all([
      db.rpc('student_xp_total', { p_student: profile.id }),
      board ? db.rpc('student_xp_leaderboard', { p_student: profile.id }) : null,
    ]);
    if (total.error || ranking?.error) throw total.error || ranking?.error;
    return json({ xp: Number(total.data), ...(board ? { ranking: ranking?.data ?? [] } : {}) });
  } catch (error) { return failure(error); }
}
