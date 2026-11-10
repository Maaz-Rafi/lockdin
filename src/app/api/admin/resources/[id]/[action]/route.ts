import { manifest, resourceFile } from '@/lib/learning/files';
type Context = { params: Promise<{ id: string; action: string }> };
export async function POST(request: Request, { params }: Context) {
  const { id, action } = await params;
  return resourceFile(request, id, action);
}
export async function GET(request: Request, { params }: Context) {
  const { id, action } = await params;
  return action === 'manifest'
    ? manifest(id, true)
    : resourceFile(request, id, action);
}
