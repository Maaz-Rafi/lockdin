import { randomUUID } from 'node:crypto';
import { body, failure, json, mutationOrigin, rateLimit, studentContext } from '@/lib/learning/server';
import { checkEntitlement } from '@/lib/guide/entitlements-server';
import { runSiteAssistant } from '@/lib/guide/site-assistant';

export const maxDuration = 60;

export async function GET() {
  try {
    const context = await studentContext();
    const entitlement = await checkEntitlement(context.db, context.profile.id, 'site_assistant');
    return json({
      entitlement,
      quickChips: [
        'Where do I find past papers?',
        'What’s my next exam?',
        'How is my progress?',
        'Take me to Lockie Session',
      ],
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext();
    await rateLimit(context.db, `site-assistant:${context.profile.id}`, 24, 300);

    const input = (await body(request, 8192)) as {
      message?: string;
      currentPath?: string;
      requestId?: string;
      reportProblem?: { page: string; detail: string } | null;
    };

    const requestId =
      typeof input.requestId === 'string' && input.requestId.trim()
        ? input.requestId.trim()
        : randomUUID();

    const reply = await runSiteAssistant(
      context,
      {
        message: typeof input.message === 'string' ? input.message : '',
        currentPath: typeof input.currentPath === 'string' ? input.currentPath : undefined,
        requestId,
        reportProblem: input.reportProblem ?? null,
      },
      request.signal,
    );

    return json(reply);
  } catch (error) {
    return failure(error);
  }
}
