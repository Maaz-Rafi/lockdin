import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';
import { normalizePersona } from '@/lib/guide/persona.mjs';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const { data, error } = await db
      .from('guide_persona_versions')
      .select('*')
      .order('version_number', { ascending: false })
      .limit(20);
    if (error) throw new LearningError(503, 'Persona history unavailable.');
    return json({
      versions: data ?? [],
      active: (data ?? []).find((v) => v.is_active) ?? (data ?? [])[0] ?? null,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 8192)) as Record<string, unknown>;

    const { data: latest } = await db
      .from('guide_persona_versions')
      .select('version_number')
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextVersion = Number(latest?.version_number ?? 0) + 1;

    let payload = input;
    if (typeof input.rollbackFromId === 'string') {
      const { data: sourceVersion } = await db
        .from('guide_persona_versions')
        .select('*')
        .eq('id', input.rollbackFromId)
        .maybeSingle();
      if (!sourceVersion) throw new LearningError(404, 'Target persona version not found.');
      payload = sourceVersion as Record<string, unknown>;
    }

    const safe = normalizePersona(payload);

    // Deactivate previous active version and insert immutable new version row
    await db.from('guide_persona_versions').update({ is_active: false }).eq('is_active', true);

    const { data: inserted, error } = await db
      .from('guide_persona_versions')
      .insert({
        version_number: nextVersion,
        lockie_name: safe.lockie_name,
        tone_dial: safe.tone_dial,
        emoji_level: safe.emoji_level,
        hinglish_enabled: safe.hinglish_enabled,
        greeting_template: safe.greeting_template,
        banned_phrases: safe.banned_phrases,
        style_instructions: safe.style_instructions,
        is_active: true,
        created_by: actor,
      })
      .select('*')
      .single();

    if (error || !inserted) throw new LearningError(503, 'Could not save persona version.');
    await audit(db, actor, 'guide:persona_publish', 'guide_persona_versions', inserted.id);
    return json({ version: inserted });
  } catch (error) {
    return failure(error);
  }
}
