import { createHash } from 'node:crypto';

export interface TeachingCacheKeyInput {
  subjectId: string;
  chapterId: string | null;
  topicId: string | null;
  sourceChecksum: string;
  promptVersion: string;
  model: string;
  mode: string;
}

/**
 * Deterministic versioned cache key for REUSABLE shared teaching content only.
 * Never include student-private progress or personal messages in shared cache keys.
 */
export function buildSharedTeachingCacheKey(input: TeachingCacheKeyInput): string {
  const canonical = [
    'lockie-teach-v1',
    input.subjectId,
    input.chapterId || 'no-chapter',
    input.topicId || 'no-topic',
    input.sourceChecksum || 'no-source',
    input.promptVersion || 'v1',
    input.model || 'default',
    input.mode || 'teach',
  ].join(':');
  return createHash('sha256').update(canonical).digest('hex');
}
