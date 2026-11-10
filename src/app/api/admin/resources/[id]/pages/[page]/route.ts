import { previewPage } from '@/lib/learning/files';
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; page: string }> },
) {
  const { id, page } = await params;
  return previewPage(id, page, request, true);
}
