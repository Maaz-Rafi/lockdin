import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const url = new URL(request.url);
    const knowledgeId = url.searchParams.get('historyFor');

    if (knowledgeId) {
      const { data: versions, error } = await db
        .from('lockie_site_knowledge_versions')
        .select('*')
        .eq('knowledge_id', knowledgeId)
        .order('version', { ascending: false })
        .limit(20);
      if (error) throw error;
      return json({ versions: versions ?? [] });
    }

    const { data: entries, error } = await db
      .from('lockie_site_knowledge')
      .select('*')
      .order('category', { ascending: true })
      .order('title', { ascending: true });
    if (error) throw error;

    return json({ entries: entries ?? [] });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 16384)) as {
      action?: string;
      id?: string;
      slug?: string;
      title?: string;
      category?: string;
      route?: string;
      summary?: string;
      body?: string;
      keywords?: string[];
      is_published?: boolean;
      versionNumber?: number;
      editNote?: string;
    };

    if (input.action === 'rollback') {
      if (!input.id || !Number.isInteger(input.versionNumber)) {
        throw new LearningError(400, 'id and versionNumber are required for rollback.');
      }
      const { data: ver, error: vErr } = await db
        .from('lockie_site_knowledge_versions')
        .select('*')
        .eq('knowledge_id', input.id)
        .eq('version', input.versionNumber)
        .maybeSingle();
      if (vErr || !ver) throw new LearningError(404, 'Version snapshot not found.');

      const { data: cur } = await db
        .from('lockie_site_knowledge')
        .select('version')
        .eq('id', input.id)
        .single();

      const nextVer = Number(cur?.version ?? 1) + 1;
      const { data: updated, error } = await db
        .from('lockie_site_knowledge')
        .update({
          title: ver.title,
          route: ver.route,
          summary: ver.summary,
          body: ver.body,
          keywords: ver.keywords,
          version: nextVer,
          updated_by: actor,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.id)
        .select('*')
        .single();
      if (error) throw error;
      await audit(db, actor, 'guide.knowledge.rollback', `lockie_site_knowledge:${input.id}`, `Rolled back to v${input.versionNumber}`);
      return json({ entry: updated });
    }

    const title = String(input.title ?? '').trim();
    const route = String(input.route ?? '').trim();
    const slug = String(input.slug ?? title.toLowerCase().replace(/[^a-z0-9]+/g, '-')).replace(/^-|-$/g, '');
    if (!title || !route.startsWith('/')) {
      throw new LearningError(400, 'title and a relative route starting with / are required.');
    }

    const keywords = Array.isArray(input.keywords)
      ? input.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 20)
      : [];
    const category = ['navigation', 'study', 'practice', 'membership', 'support'].includes(String(input.category))
      ? String(input.category)
      : 'navigation';

    if (input.id) {
      const { data: existing } = await db
        .from('lockie_site_knowledge')
        .select('*')
        .eq('id', input.id)
        .maybeSingle();
      if (!existing) throw new LearningError(404, 'Knowledge entry not found.');

      // Snapshot previous version before updating
      await db.from('lockie_site_knowledge_versions').upsert(
        {
          knowledge_id: existing.id,
          version: existing.version,
          title: existing.title,
          route: existing.route,
          summary: existing.summary,
          body: existing.body,
          keywords: existing.keywords,
          edit_note: String(input.editNote ?? 'Updated entry').slice(0, 240),
          edited_by: actor,
        },
        { onConflict: 'knowledge_id,version', ignoreDuplicates: true },
      );

      const nextVer = Number(existing.version ?? 1) + 1;
      const { data: updated, error } = await db
        .from('lockie_site_knowledge')
        .update({
          title,
          category,
          route,
          summary: String(input.summary ?? '').trim(),
          body: String(input.body ?? '').trim(),
          keywords,
          is_published: input.is_published !== false,
          version: nextVer,
          updated_by: actor,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.id)
        .select('*')
        .single();
      if (error) throw error;
      await audit(db, actor, 'guide.knowledge.update', `lockie_site_knowledge:${input.id}`, `Updated ${title} to v${nextVer}`);
      return json({ entry: updated });
    }

    const { data: created, error } = await db
      .from('lockie_site_knowledge')
      .insert({
        slug,
        title,
        category,
        route,
        summary: String(input.summary ?? '').trim(),
        body: String(input.body ?? '').trim(),
        keywords,
        is_published: input.is_published !== false,
        version: 1,
        updated_by: actor,
      })
      .select('*')
      .single();
    if (error) throw error;
    await audit(db, actor, 'guide.knowledge.create', `lockie_site_knowledge:${created.id}`, `Created ${title}`);
    return json({ entry: created }, 201);
  } catch (error) {
    return failure(error);
  }
}
