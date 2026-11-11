import { downloadProfessorOriginal } from '@/lib/learning/files';

export const maxDuration = 150;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return downloadProfessorOriginal(request, (await params).id);
}
