import { failure, json, studentContext } from '@/lib/learning/server';
import { getEffectiveStudentSemester } from '@/lib/learning/semester-scope';
export async function GET() {
  try {
    const { db, profile } = await studentContext();
    const effective = await getEffectiveStudentSemester(db, profile);
    const { data, error } = await db.rpc('semester_focus', { p_student: profile.id, p_semester: effective.semesterNumber }).single();
    if (error) throw error;
    return json(data);
  } catch (error) { return failure(error); }
}
