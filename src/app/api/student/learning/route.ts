import { catalog, dashboardCatalog, failure, json, studentContext, vaultCatalog } from '@/lib/learning/server';
export async function GET(request: Request) {
  try {
    const context = await studentContext();
    const view = new URL(request.url).searchParams.get('view');
    if (view === 'dashboard') return json(await dashboardCatalog(context));
    if (view === 'vault') return json(await vaultCatalog(context));
    return json(await catalog(context, 'student-list'));
  } catch (error) {
    return failure(error);
  }
}
