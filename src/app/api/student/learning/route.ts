import { catalog, dashboardCatalog, failure, json, studentContext } from '@/lib/learning/server';
export async function GET(request: Request) {
  try {
    const context = await studentContext();
    return json(new URL(request.url).searchParams.get('view') === 'dashboard'
      ? await dashboardCatalog(context)
      : await catalog(context, 'student-list'));
  } catch (error) {
    return failure(error);
  }
}
