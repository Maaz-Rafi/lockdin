import { studyAI } from '@/lib/learning/ai';

export const maxDuration = 90;

export async function POST(request: Request) {
  return studyAI(request, 'guide');
}
