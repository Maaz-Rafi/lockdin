import { randomUUID } from 'node:crypto';
import { body, failure, json, mutationOrigin, rateLimit, studentContext } from '@/lib/learning/server';
import { checkEntitlement } from '@/lib/guide/entitlements-server';
import { buildContextualSuggestionChips } from '@/lib/guide/answer-engine';
import { planChips } from '@/lib/billing/help.mjs';
import { liveReply } from '@/lib/guide/live-draft';
import { runSiteAssistant } from '@/lib/guide/site-assistant';

export const maxDuration = 120;

export async function GET(request: Request) {
  try {
    const context = await studentContext();
    const params = new URL(request.url).searchParams;
    const currentPath = params.get('path') || '/';
    const [entitlement, chips] = await Promise.all([
      checkEntitlement(context.db, context.profile.id, 'site_assistant'),
      buildContextualSuggestionChips(context.db, currentPath),
    ]);
    return json({
      entitlement,
      quickChips: planChips(currentPath).length ? planChips(currentPath) : chips.length
        ? chips
        : [
            { label: 'Where do I find past papers?', prompt: 'Where do I find past papers?' },
            { label: 'What’s my next exam?', prompt: 'What’s my next exam?' },
            { label: 'How is my progress?', prompt: 'How is my progress?' },
            { label: 'Take me to Lockie Session', prompt: 'Take me to Lockie Session' },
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

    const input = (await body(request, 16384)) as {
      message?: string;
      currentPath?: string;
      requestId?: string;
      reportProblem?: { page: string; detail: string } | null;
    };

    const requestId =
      typeof input.requestId === 'string' && input.requestId.trim()
        ? input.requestId.trim()
        : randomUUID();

    // Lockie's words show up while he writes them, so a long explanation is never a long wait.
    return await liveReply(request, () => runSiteAssistant(
      context,
      {
        message: typeof input.message === 'string' ? input.message : '',
        currentPath: typeof input.currentPath === 'string' ? input.currentPath : undefined,
        requestId,
        reportProblem: input.reportProblem ?? null,
      },
      request.signal,
    ));
  } catch (error) {
    return failure(error);
  }
}
