import { failure, json, studentContext } from '@/lib/learning/server';
import { getOrAdvanceDocumentExplainStatus } from '@/lib/guide/explain-server';

export const maxDuration = 60;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const context = await studentContext();
    const url = new URL(request.url);
    const advance = url.searchParams.get('advance') !== 'false';
    return json(await getOrAdvanceDocumentExplainStatus(context, id, advance));
  } catch (error) {
    return failure(error);
  }
}
