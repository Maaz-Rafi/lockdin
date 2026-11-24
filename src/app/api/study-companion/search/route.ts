import { body, failure, json, LearningError, mutationOrigin, rateLimit, studentContext } from '@/lib/learning/server';
import { authorisedSources } from '@/lib/learning/study-sources';
import { noteSearchPassages, readStudySearchInput, studySearchStatus, validStudySearchResults } from '@/lib/learning/study-search.mjs';

export async function POST(request: Request) {
  try {
    const context = await studentContext(true);
    mutationOrigin(request);
    const parsed = readStudySearchInput(await body(request, 16000)) as {
      ok: boolean; query?: string; ids?: string[]; message?: string; code?: string;
    };
    if (!parsed.ok || typeof parsed.query !== 'string' || !Array.isArray(parsed.ids))
      throw new LearningError(400, parsed.message ?? 'Search input is invalid.', parsed.code ?? 'STUDY_SEARCH_INVALID');
    const { query, ids } = parsed as { ok: true; query: string; ids: string[] };
    const sources = await authorisedSources(context, ids);
    const statuses = sources.map(source => ({ id: source.id, title: source.title, status: 'ready · search when a query is entered' }));
    if (!query || !sources.length) {
      return json({ results: [], sources: sources.map(source => ({ ...statuses.find(item => item.id === source.id)!, status: source.content !== undefined ? 'ready · personal note' : 'ready · search when a query is entered' })) });
    }
    await rateLimit(context.db, `study-search:${context.profile.id}`, 30);

    const shared = sources.filter(source => !source.privateDocument && source.version);
    const privateDocuments = sources.filter(source => source.privateDocument && source.version);
    const [sharedPassages, privatePassages, sharedVersionRows] = await Promise.all([
      shared.length ? context.db.rpc('study_passages', {
        p_versions: shared.map(source => source.version), p_question: query, p_overview: false,
      }) : Promise.resolve({ data: [], error: null }),
      privateDocuments.length ? context.db.rpc('study_private_passages', {
        p_owner: context.profile.id, p_ids: privateDocuments.map(source => source.version), p_question: query, p_overview: false,
      }) : Promise.resolve({ data: [], error: null }),
      shared.length ? context.db.from('resource_versions').select('id,status').in('id', shared.map(source => source.version))
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (sharedPassages.error || privatePassages.error || sharedVersionRows.error)
      throw new LearningError(503, 'Source processing status is temporarily unavailable.', 'STUDY_SEARCH_UNAVAILABLE');

    const processingByVersion = new Map((sharedVersionRows.data ?? []).map(row => [row.id, row.status]));
    const notePassages = noteSearchPassages(sources.filter(source => source.content !== undefined), query);
    const indexedPassages = [...(sharedPassages.data ?? []), ...(privatePassages.data ?? [])];
    const results = validStudySearchResults(sources, [...indexedPassages, ...notePassages]);
    const matched = new Set(results.map(item => item.citation.resourceId));
    // The bounded retrieval RPC includes one sample passage per indexed version,
    // even when that passage does not match the query. Its IDs safely reveal index presence.
    const indexedIds = new Set(indexedPassages.map(passage => passage.resource_id));
    const sourceStatuses = sources.map(source => {
      const versionStatus = source.version ? processingByVersion.get(source.version) : null;
      const indexed = source.content !== undefined || indexedIds.has(source.id);
      return { id: source.id, title: source.title,
        status: studySearchStatus(source, { indexed, matched: matched.has(source.id),
          processing: versionStatus && versionStatus !== 'ready' ? versionStatus : null }),
        searchable: source.content !== undefined || indexedIds.has(source.id) };
    });
    return json({ results, sources: sourceStatuses });
  } catch (error) {
    return failure(error);
  }
}
