import { failure, json, studentContext } from '@/lib/learning/server';
export async function GET() {
  try {
    const { paid, entitlement } = await studentContext();
    return json({ paid, entitlement });
  } catch (error) {
    return failure(error);
  }
}
