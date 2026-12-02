import 'server-only';

const WORKFLOW_DISPATCH_URL =
  'https://api.github.com/repos/Maaz-Rafi/lockdin/actions/workflows/production-document-processor.yml/dispatches';

export function workerDispatchConfigured(): boolean {
  const token = process.env.LOCKDIN_GITHUB_DISPATCH_TOKEN?.trim() || '';
  return Boolean(token && !token.includes('your-'));
}

export async function triggerProductionWorker(): Promise<boolean> {
  const token = process.env.LOCKDIN_GITHUB_DISPATCH_TOKEN?.trim() || '';
  if (!token || token.includes('your-')) return false;
  try {
    const response = await fetch(WORKFLOW_DISPATCH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ ref: 'master', inputs: { passes: '4' } }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      console.warn('Production worker dispatch returned non-OK status', { status: response.status });
      return false;
    }
    return true;
  } catch (error) {
    console.warn('Production worker dispatch failed', {
      code: error instanceof Error ? error.name : 'unknown',
    });
    return false;
  }
}
