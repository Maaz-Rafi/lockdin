import { privateDocumentJob } from '@/lib/learning/private-document-jobs';
export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  return privateDocumentJob(request, (await params).action);
}
