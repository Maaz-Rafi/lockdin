#!/usr/bin/env node
/**
 * Safe DRY-RUN audit helper for chapter chunk metadata.
 * Never mutates Production or overwrites existing valid chapter_id values.
 *
 * Usage:
 *   node scripts/audit-chapter-chunks.mjs
 */
console.log(
  JSON.stringify(
    {
      mode: 'dry-run',
      migrationToApplyAfterApproval: 'supabase/migrations/20261225000001_pass1_chunk_backfill_and_health.sql',
      alreadyAppliedDoNotRerun: 'supabase/migrations/20261224000001_pass1_topic_graph_and_context_integrity.sql',
      readOnlyAuditSql:
        "SELECT s.code, u.name AS chapter, count(dc.id) AS total_chunks, count(*) FILTER (WHERE dc.chapter_id IS NULL) AS null_chapter_chunks FROM public.units u JOIN public.subjects s ON s.id = u.subject_id LEFT JOIN public.resources r ON r.unit_id = u.id LEFT JOIN public.document_chunks dc ON dc.resource_id = r.id GROUP BY s.code, u.name ORDER BY s.code, u.name;",
    },
    null,
    2,
  ),
);
