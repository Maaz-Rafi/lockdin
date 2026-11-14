import { downloadSyllabusDocument } from '@/lib/learning/syllabus-documents';

export const maxDuration = 120;
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return downloadSyllabusDocument(request, (await params).id);
}
