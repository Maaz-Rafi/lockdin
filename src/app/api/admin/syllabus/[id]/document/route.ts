import { downloadSyllabusDocument, manageSyllabusDocument } from '@/lib/learning/syllabus-documents';

export const maxDuration = 120;
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  return downloadSyllabusDocument(request, (await params).id, true);
}
export async function POST(request: Request, { params }: Context) {
  return manageSyllabusDocument(request, (await params).id);
}
