import { catalog, dashboardCatalog, failure, json, studentContext, vaultCatalog } from '@/lib/learning/server';
export async function GET(request: Request) {
  try {
    const context = await studentContext();
    const params = new URL(request.url).searchParams;
    const view = params.get('view');
    const viewing = params.get('viewingSemesterId') ?? params.get('semester');
    if (view === 'dashboard') return json(await dashboardCatalog(context, viewing));
    if (view === 'vault') return json(await vaultCatalog(context, viewing));
    return json(await catalog(context, 'student-list', viewing));
  } catch (error) {
    return failure(error);
  }
}
