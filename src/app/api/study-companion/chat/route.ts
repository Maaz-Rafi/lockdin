import { studyAI } from '@/lib/learning/ai';
export async function POST(request: Request) {
  return studyAI(request, false);
}
