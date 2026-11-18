import 'server-only';
import { revalidateTag } from 'next/cache';

export const publishedCatalogTag = 'learning:published-catalog';
export const featuredExamTag = 'learning:featured-exam';

export function invalidateLearningMetadata(entity: string) {
  if (entity === 'exam-events') revalidateTag(featuredExamTag, { expire: 0 });
  if (['semesters', 'subjects', 'chapters', 'topics', 'syllabi', 'syllabus-items'].includes(entity)) {
    revalidateTag(publishedCatalogTag, { expire: 0 });
  }
}
