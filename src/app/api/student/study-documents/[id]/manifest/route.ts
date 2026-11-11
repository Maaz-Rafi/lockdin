import { privatePreview } from '@/lib/learning/private-viewer';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return privatePreview(request, (await params).id);
}
