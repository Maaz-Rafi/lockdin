import { privatePreview } from '@/lib/learning/private-viewer';
export async function GET(request: Request, { params }: { params: Promise<{ id: string; page: string }> }) {
  const { id, page } = await params;
  return privatePreview(request, id, page);
}
