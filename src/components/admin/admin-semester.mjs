/**
 * The semesters Admin can pick for a batch. A batch without its own semesters gets all of them.
 * @template {{ id: string, batch_id?: string | null }} T
 * @param {T[]} semesters
 * @param {string} batchId
 * @returns {T[]}
 */
export function semestersOf(semesters, batchId) {
  if (batchId === 'all') return semesters;
  const own = semesters.filter((item) => !item.batch_id || item.batch_id === batchId);
  return own.length ? own : semesters;
}

/** The semester a batch is in now, or '' when nothing says so. */
export function currentSemesterId(batches, semesters, batchId) {
  const own = semestersOf(semesters, batchId);
  const set = batches.find((item) => item.id === batchId)?.current_semester_id;
  return (
    own.find((item) => item.id === set) ??
    own.find((item) => item.is_current && item.status === 'published') ??
    own.find((item) => item.status === 'published') ??
    own[0]
  )?.id ?? '';
}

/**
 * What the Admin console opens with: the batch and semester picked last time. When the batch has moved
 * to a new semester since then, the old pick is dropped, so Admin never keeps working in last semester.
 */
export function openingSemester({ batches, semesters, batch, semester, seen }) {
  const batchId = batch && (batch === 'all' || batches.some((item) => item.id === batch)) ? batch : (batches[0]?.id ?? 'all');
  const now = currentSemesterId(batches, semesters, batchId);
  const known = semester === 'all' || semester === 'unassigned' ||
    semestersOf(semesters, batchId).some((item) => item.id === semester);
  return { batch: batchId, semester: known && seen === now ? semester : now || 'all', now };
}
