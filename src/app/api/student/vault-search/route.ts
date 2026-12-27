import { failure, json, LearningError, rateLimit, studentContext, vaultCatalog } from '@/lib/learning/server';
import { rankSlides, searchWords } from '@/lib/learning/vault.mjs';

type Chunk = { resource_id: string; page_number: number; content: string };

/** Finds a word inside the slides of the files this student may open. */
export async function GET(request: Request) {
  try {
    const context = await studentContext();
    const params = new URL(request.url).searchParams;
    const words = searchWords((params.get('q') ?? '').slice(0, 80)).filter((word) => word.length > 1);
    if (!words.some((word) => word.length > 2)) return json({ slides: [] });
    await rateLimit(context.db, `vault-search:${context.profile.id}`, 60);
    const { resources } = await vaultCatalog(context, params.get('viewingSemesterId'));
    const versions = resources
      .filter((file) => file.accessible && file.file_kind !== 'link' && file.active_version_id)
      .map((file) => file.active_version_id!);
    const groups: string[][] = [];
    for (let i = 0; i < versions.length; i += 80) groups.push(versions.slice(i, i + 80));
    const query = words.map((word) => `${word}:*`).join(' & ');
    const found = await Promise.all(groups.map((group) => context.db.from('document_chunks')
      .select('resource_id,page_number,content').in('version_id', group)
      .textSearch('search_vector', query, { config: 'english' }).limit(60)));
    if (found.some((result) => result.error)) throw new LearningError(503, 'Slide search is unavailable right now.');
    return json({ slides: rankSlides(found.flatMap((result) => (result.data ?? []) as Chunk[]), words) });
  } catch (error) { return failure(error); }
}
