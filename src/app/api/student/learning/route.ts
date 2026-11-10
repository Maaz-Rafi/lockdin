import { catalog, failure, json, studentContext } from '@/lib/learning/server';
export async function GET() {
  try {
    return json(await catalog(await studentContext()));
  } catch (error) {
    return failure(error);
  }
}
