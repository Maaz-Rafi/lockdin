import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSemesterFilterOptions,
  filterSubjectsBySemester,
  formatSemesterLabel,
  isMissingSemesterTableError,
  sortSemesters,
  subjectSemesterLabel,
  validateSemesterPayload,
  validateSubjectAssignments,
} from '../../src/lib/learning/semesters.mjs';

const sem1Id = '11111111-1111-4111-8111-111111111111';
const sem2Id = '22222222-2222-4222-8222-222222222222';
const semDraftId = '33333333-3333-4333-8333-333333333333';
const semArchivedId = '44444444-4444-4444-8444-444444444444';

const subA = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Accounting', code: 'BBA101', slug: 'accounting', semester: 1, sort_order: 2 };
const subB = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', name: 'Economics', code: 'BBA102', slug: 'economics', semester: 1, sort_order: 1 };
const subC = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Marketing', code: 'BBA201', slug: 'marketing', semester: 2, sort_order: 3 };
const subUnassigned = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', name: 'Legacy Ethics', code: 'BBA199', slug: 'ethics', semester: 1, sort_order: 4 };

const subjects = [subA, subB, subC, subUnassigned];

const semesters = [
  { id: sem2Id, name: 'Semester 2', semester_number: 2, academic_year: '2026–27', batch_label: '', status: 'published', sort_order: 2, is_current: false },
  { id: sem1Id, name: 'Semester 1', semester_number: 1, academic_year: '2026–27', batch_label: 'BBA 2026–29', status: 'published', sort_order: 1, is_current: true },
  { id: semDraftId, name: 'Semester 3', semester_number: 3, academic_year: '2027–28', batch_label: '', status: 'draft', sort_order: 3, is_current: false },
  { id: semArchivedId, name: 'Semester 1', semester_number: 1, academic_year: '2025–26', batch_label: '', status: 'archived', sort_order: 0, is_current: false },
];

const links = [
  { semester_id: sem1Id, subject_id: subA.id, sort_order: 0 },
  { semester_id: sem1Id, subject_id: subB.id, sort_order: 1 },
  // Reuse subA in Semester 2 without duplicating its subject record
  { semester_id: sem2Id, subject_id: subC.id, sort_order: 0 },
  { semester_id: sem2Id, subject_id: subA.id, sort_order: 1 },
  // Archived & draft links should never leak into published student options
  { semester_id: semDraftId, subject_id: subUnassigned.id, sort_order: 0 },
  { semester_id: semArchivedId, subject_id: subUnassigned.id, sort_order: 0 },
];

test('formatSemesterLabel and sortSemesters handle multi-year and batch metadata cleanly', () => {
  const ordered = sortSemesters(semesters);
  assert.equal(ordered[0].id, semArchivedId);
  assert.equal(ordered[1].id, sem1Id);
  assert.equal(ordered[2].id, sem2Id);
  assert.equal(formatSemesterLabel(semesters[1]), 'Semester 1 · 2026–27 (BBA 2026–29)');
  assert.equal(formatSemesterLabel(semesters[0]), 'Semester 2 · 2026–27');
});

test('student filter exposes only published semesters, preserves subject ordering, allows subject reuse, and keeps unassigned subjects visible', () => {
  const menu = buildSemesterFilterOptions(subjects, semesters, links);
  assert.equal(menu.managed, true);
  assert.deepEqual(
    menu.options.map((item) => item.value),
    [`sem:${sem1Id}`, `sem:${sem2Id}`, 'unassigned'],
  );
  assert.equal(menu.unassignedCount, 1);

  // All semesters keeps every published subject including unassigned
  assert.equal(filterSubjectsBySemester(subjects, 'all', semesters, links).length, 4);

  // Semester 1 uses semester_subjects.sort_order (subA before subB even though subB has lower global sort_order)
  assert.deepEqual(
    filterSubjectsBySemester(subjects, `sem:${sem1Id}`, semesters, links).map((s) => s.id),
    [subA.id, subB.id],
  );

  // Semester 2 reuses subA after subC
  assert.deepEqual(
    filterSubjectsBySemester(subjects, `sem:${sem2Id}`, semesters, links).map((s) => s.id),
    [subC.id, subA.id],
  );

  // Draft and archived semesters return no subjects to students
  assert.deepEqual(filterSubjectsBySemester(subjects, `sem:${semDraftId}`, semesters, links), []);
  assert.deepEqual(filterSubjectsBySemester(subjects, `sem:${semArchivedId}`, semesters, links), []);

  // Unassigned fallback keeps subUnassigned visible
  assert.deepEqual(
    filterSubjectsBySemester(subjects, 'unassigned', semesters, links).map((s) => s.id),
    [subUnassigned.id],
  );

  // Subject badge labels reflect assigned published semesters or legacy fallback
  assert.equal(subjectSemesterLabel(subA, semesters, links), 'Semester 1 · 2026–27 (BBA 2026–29) +1');
  assert.equal(subjectSemesterLabel(subUnassigned, semesters, links), 'Semester 1');
});

test('pre-migration or empty managed semesters fall back safely to legacy subject.semester integers', () => {
  const menu = buildSemesterFilterOptions(subjects, [], []);
  assert.equal(menu.managed, false);
  assert.deepEqual(
    menu.options.map((item) => ({ value: item.value, label: item.label })),
    [
      { value: '1', label: 'Semester 1' },
      { value: '2', label: 'Semester 2' },
    ],
  );
  assert.deepEqual(
    filterSubjectsBySemester(subjects, '2', [], []).map((s) => s.id),
    [subC.id],
  );
  assert.equal(isMissingSemesterTableError({ code: '42P01', message: 'relation "academic_semesters" does not exist' }), true);
  assert.equal(isMissingSemesterTableError({ code: 'PGRST205', message: 'table not found' }), true);
  assert.equal(isMissingSemesterTableError({ code: '23505', message: 'duplicate key' }), false);
});

test('semester creation/update and subject assignment validators reject invalid inputs and deduplicate order', () => {
  const okCreate = validateSemesterPayload(
    { name: ' Semester 4 ', semester_number: 4, academic_year: '2027–28', batch_label: 'BBA 2026–29', status: 'draft', sort_order: 4, is_current: false },
    true,
  );
  assert.equal(okCreate.ok, true);
  assert.equal(okCreate.data.name, 'Semester 4');

  assert.equal(validateSemesterPayload({ name: '', semester_number: 1 }, true).ok, false);
  assert.equal(validateSemesterPayload({ name: 'Sem 99', semester_number: 99 }, true).ok, false);
  assert.equal(validateSemesterPayload({ name: 'Sem 1', semester_number: 1, status: 'deleted' }, true).ok, false);

  const assign = validateSubjectAssignments([subB.id, subA.id, subB.id]);
  assert.equal(assign.ok, true);
  assert.deepEqual(assign.items, [
    { subject_id: subB.id, sort_order: 0 },
    { subject_id: subA.id, sort_order: 1 },
  ]);
  assert.equal(validateSubjectAssignments(['not-a-uuid']).ok, false);
});

test('assignment validation accepts existing PostgreSQL UUIDs without RFC version bits', () => {
  const existingSubjectIds = [
    '11111111-0000-0000-0000-000000000001',
    '11111111-0000-0000-0000-000000000002',
    '11111111-0000-0000-0000-000000000003',
    '11111111-0000-0000-0000-000000000004',
    '11111111-0000-0000-0000-000000000005',
  ];
  const parsed = validateSubjectAssignments(existingSubjectIds);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.items, existingSubjectIds.map((subject_id, sort_order) => ({ subject_id, sort_order })));
});

test('assignment validation rejects missing, malformed, and mixed invalid IDs while allowing link removal', () => {
  const validId = '11111111-0000-0000-0000-000000000001';
  assert.equal(validateSubjectAssignments(undefined).ok, false);
  assert.equal(validateSubjectAssignments([undefined]).ok, false);
  assert.equal(validateSubjectAssignments([{ code: 'BBA101' }]).ok, false);
  assert.equal(validateSubjectAssignments(['11111111-0000-0000-0000-00000000000Z']).ok, false);
  assert.equal(validateSubjectAssignments([validId, 'not-a-uuid']).ok, false);
  assert.deepEqual(validateSubjectAssignments([]), { ok: true, items: [] });
});

test('existing subjects can be reordered, counted for students, removed from links, and reused without copies', () => {
  const existingSubjectIds = [
    '11111111-0000-0000-0000-000000000001',
    '11111111-0000-0000-0000-000000000002',
    '11111111-0000-0000-0000-000000000003',
    '11111111-0000-0000-0000-000000000004',
    '11111111-0000-0000-0000-000000000005',
  ];
  const existingSubjects = existingSubjectIds.map((id, index) => ({
    id,
    name: `Existing subject ${index + 1}`,
    code: `BBA10${index + 1}`,
    slug: `existing-subject-${index + 1}`,
    semester: 1,
    status: 'published',
    sort_order: index,
  }));
  const reordered = [existingSubjectIds[2], existingSubjectIds[0], existingSubjectIds[1], existingSubjectIds[4], existingSubjectIds[3]];
  const parsed = validateSubjectAssignments(reordered);
  const savedLinks = parsed.items.map((item) => ({ semester_id: sem1Id, ...item }));
  const menu = buildSemesterFilterOptions(existingSubjects, [semesters[1]], savedLinks);
  assert.equal(menu.options.find((item) => item.value === `sem:${sem1Id}`).count, 5);
  assert.deepEqual(
    filterSubjectsBySemester(existingSubjects, `sem:${sem1Id}`, [semesters[1]], savedLinks).map((subject) => subject.id),
    reordered,
  );

  const removedLinks = validateSubjectAssignments([]).items;
  assert.equal(removedLinks.length, 0);
  assert.equal(existingSubjects.length, 5, 'removing assignments must not remove subject records');
  assert.equal(buildSemesterFilterOptions(existingSubjects, [semesters[1]], []).unassignedCount, 5);
});
