import { manifest } from '@/lib/learning/files';
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return manifest((await params).id);
}
