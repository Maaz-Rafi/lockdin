import { failure, json, studentContext } from '@/lib/learning/server';
export async function GET() {
  try {
    const { db, profile } = await studentContext();
    const { data, error } = await db.rpc('semester_focus', { p_student: profile.id, p_semester: profile.semester }).single();
    if (error) throw error;
    return json(data);
  } catch (error) { return failure(error); }
}
