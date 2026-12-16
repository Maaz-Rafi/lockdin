// PostgreSQL's uuid type stores 128-bit values but does not require RFC 4122
// version/variant bits. Keep checking canonical UUID syntax without rejecting
// valid deterministic IDs used by existing subject records and seed data.
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const VALID_STATUSES = new Set(['draft', 'published', 'archived']);

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

export function isMissingSemesterTableError(error) {
  if (!error || typeof error !== 'object') return false;
  const code = String(error.code ?? '');
  const message = String(error.message ?? '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    message.includes('academic_semesters') && message.includes('does not exist') ||
    message.includes('semester_subjects') && message.includes('does not exist')
  );
}

export function sortSemesters(semesters = []) {
  return [...semesters].sort((a, b) => {
    const orderDiff = Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0);
    if (orderDiff !== 0) return orderDiff;
    const numDiff = Number(a.semester_number ?? 0) - Number(b.semester_number ?? 0);
    if (numDiff !== 0) return numDiff;
    const yearDiff = String(a.academic_year ?? '').localeCompare(String(b.academic_year ?? ''));
    if (yearDiff !== 0) return yearDiff;
    return String(a.name ?? '').localeCompare(String(b.name ?? ''));
  });
}

export function formatSemesterLabel(semester) {
  const parts = [String(semester?.name ?? '').trim()].filter(Boolean);
  const year = String(semester?.academic_year ?? '').trim();
  const batch = String(semester?.batch_label ?? '').trim();
  if (year) parts.push(year);
  const base = parts.join(' · ') || `Semester ${semester?.semester_number ?? ''}`.trim();
  return batch ? `${base} (${batch})` : base;
}

export function buildSemesterFilterOptions(subjects = [], semesters = [], semesterSubjects = []) {
  const publishedSemesters = sortSemesters(semesters.filter((item) => item.status === 'published'));
  if (!publishedSemesters.length) {
    const legacyNumbers = [...new Set(subjects.map((subject) => Number(subject.semester)).filter((n) => Number.isFinite(n)))]
      .sort((a, b) => a - b);
    return {
      managed: false,
      options: legacyNumbers.map((num) => ({
        value: String(num),
        label: `Semester ${num}`,
        count: subjects.filter((subject) => Number(subject.semester) === num).length,
      })),
      unassignedCount: 0,
    };
  }

  const subjectIds = new Set(subjects.map((subject) => subject.id));
  const publishedIds = new Set(publishedSemesters.map((semester) => semester.id));
  const validAssignments = semesterSubjects.filter(
    (link) => publishedIds.has(link.semester_id) && subjectIds.has(link.subject_id),
  );
  const assignedSubjectIds = new Set(validAssignments.map((link) => link.subject_id));
  const unassignedCount = subjects.filter((subject) => !assignedSubjectIds.has(subject.id)).length;

  const options = publishedSemesters.map((semester) => {
    const count = validAssignments.filter((link) => link.semester_id === semester.id).length;
    return {
      value: `sem:${semester.id}`,
      label: formatSemesterLabel(semester),
      count,
      isCurrent: Boolean(semester.is_current),
    };
  });

  if (unassignedCount > 0) {
    options.push({
      value: 'unassigned',
      label: 'Unassigned subjects',
      count: unassignedCount,
      isCurrent: false,
    });
  }

  return { managed: true, options, unassignedCount };
}

export function filterSubjectsBySemester(subjects = [], selected = 'all', semesters = [], semesterSubjects = []) {
  const sortedDefault = [...subjects].sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));
  if (!selected || selected === 'all') return sortedDefault;

  const publishedIds = new Set(semesters.filter((item) => item.status === 'published').map((item) => item.id));

  if (selected === 'unassigned') {
    const assigned = new Set(
      semesterSubjects.filter((link) => publishedIds.has(link.semester_id)).map((link) => link.subject_id),
    );
    return sortedDefault.filter((subject) => !assigned.has(subject.id));
  }

  if (selected.startsWith('sem:')) {
    const semesterId = selected.slice(4);
    if (!publishedIds.has(semesterId)) return [];
    const orderMap = new Map(
      semesterSubjects
        .filter((link) => link.semester_id === semesterId)
        .map((link) => [link.subject_id, Number(link.sort_order ?? 0)]),
    );
    return sortedDefault
      .filter((subject) => orderMap.has(subject.id))
      .sort((a, b) => {
        const diff = (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0);
        return diff !== 0 ? diff : Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0);
      });
  }

  return sortedDefault.filter((subject) => String(subject.semester) === selected);
}

export function subjectSemesterLabel(subject, semesters = [], semesterSubjects = []) {
  const published = new Map(
    sortSemesters(semesters.filter((item) => item.status === 'published')).map((item) => [item.id, item]),
  );
  const matched = semesterSubjects
    .filter((link) => link.subject_id === subject.id && published.has(link.semester_id))
    .map((link) => published.get(link.semester_id));
  if (!matched.length) return `Semester ${subject.semester}`;
  const ordered = sortSemesters(matched);
  if (ordered.length === 1) return formatSemesterLabel(ordered[0]);
  return `${formatSemesterLabel(ordered[0])} +${ordered.length - 1}`;
}

export function validateSemesterPayload(input, create = false) {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Invalid semester payload.' };
  }
  const result = {};

  if (create || input.name !== undefined) {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 120) {
      return { ok: false, error: 'Enter a semester display name (1–120 characters).' };
    }
    result.name = name;
  }

  if (create || input.semester_number !== undefined) {
    const num = Number(input.semester_number);
    if (!Number.isInteger(num) || num < 1 || num > 24) {
      return { ok: false, error: 'Semester number must be an integer between 1 and 24.' };
    }
    result.semester_number = num;
  }

  if (create || input.academic_year !== undefined) {
    const year = typeof input.academic_year === 'string' ? input.academic_year.trim() : '';
    if (year.length > 40) {
      return { ok: false, error: 'Academic year must be 40 characters or fewer.' };
    }
    result.academic_year = year;
  }

  if (create || input.batch_id !== undefined) {
    if (input.batch_id == null || input.batch_id === '') {
      result.batch_id = null;
    } else if (isUuid(input.batch_id)) {
      result.batch_id = String(input.batch_id).trim();
    } else {
      return { ok: false, error: 'Choose a valid batch for this semester.' };
    }
  }

  if (create || input.batch_label !== undefined) {
    const batch = typeof input.batch_label === 'string' ? input.batch_label.trim() : '';
    if (batch.length > 80) {
      return { ok: false, error: 'Batch label must be 80 characters or fewer.' };
    }
    result.batch_label = batch;
  }

  if (create || input.description !== undefined) {
    const description = typeof input.description === 'string' ? input.description.trim() : '';
    if (description.length > 500) {
      return { ok: false, error: 'Description must be 500 characters or fewer.' };
    }
    result.description = description;
  }

  if (create || input.sort_order !== undefined) {
    const order = input.sort_order === undefined ? 0 : Number(input.sort_order);
    if (!Number.isInteger(order) || order < 0 || order > 10000) {
      return { ok: false, error: 'Display order must be an integer between 0 and 10000.' };
    }
    result.sort_order = order;
  }

  if (create || input.status !== undefined) {
    const status = input.status === undefined ? 'draft' : String(input.status);
    if (!VALID_STATUSES.has(status)) {
      return { ok: false, error: 'Status must be draft, published, or archived.' };
    }
    result.status = status;
  }

  if (input.is_current !== undefined) {
    if (typeof input.is_current !== 'boolean') {
      return { ok: false, error: 'Current semester flag must be true or false.' };
    }
    result.is_current = input.is_current;
  } else if (create) {
    result.is_current = false;
  }

  return { ok: true, data: result };
}

export function validateSubjectAssignments(subjectIds) {
  if (!Array.isArray(subjectIds)) {
    return { ok: false, error: 'Subject list must be an array of subject IDs.' };
  }
  if (subjectIds.length > 200) {
    return { ok: false, error: 'A semester cannot exceed 200 assigned subjects.' };
  }
  const seen = new Set();
  const normalized = [];
  for (const raw of subjectIds) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (!isUuid(id)) {
      return { ok: false, error: 'Every assigned subject must have a valid ID.' };
    }
    if (seen.has(id)) continue;
    seen.add(id);
    normalized.push({ subject_id: id, sort_order: normalized.length });
  }
  return { ok: true, items: normalized };
}
