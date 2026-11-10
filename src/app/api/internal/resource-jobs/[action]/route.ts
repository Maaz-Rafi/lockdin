import { workerJob } from '@/lib/learning/jobs';
export async function POST(
  request: Request,
  { params }: { params: Promise<{ action: string }> },
) {
  return workerJob(request, (await params).action);
}
