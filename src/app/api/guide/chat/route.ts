import { failure, mutationOrigin } from '@/lib/learning/server';
import { handleGuideChatRequest } from '@/lib/guide/agent';

export const maxDuration = 90;

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    return await handleGuideChatRequest(request);
  } catch (error) {
    return failure(error);
  }
}
