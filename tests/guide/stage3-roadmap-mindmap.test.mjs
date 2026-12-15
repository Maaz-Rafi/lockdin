import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildDescriptiveDaySchedule, buildRoadmapPlan, describeReplanReason } from '../../src/lib/guide/planner.mjs';

const ROOT = process.cwd();

test('Stage 3 planner produces descriptive learning goals and day-by-day blocks', () => {
  const topics = [
    {
      id: 't1',
      name: 'Matrix Algebra',
      importance: 5,
      exam_weightage: 30,
      admin_pin: true,
      status: 'published',
      sort_order: 1,
    },
    {
      id: 't2',
      name: 'Probability Trees',
      importance: 4,
      exam_weightage: 20,
      admin_pin: false,
      status: 'published',
      sort_order: 2,
    },
  ];

  const plan = buildRoadmapPlan({
    subjectId: 'sub-1',
    topics,
    examEvent: { id: 'ex-1', start_date: '2026-12-25' },
    now: new Date('2026-12-19T06:00:00Z'),
  });

  assert.ok(plan.items.length >= 4);
  for (const item of plan.items) {
    assert.equal(item.title.startsWith('Core revision:'), false, 'Should avoid generic Core revision label');
  }

  const descriptive = buildDescriptiveDaySchedule(plan.items, { start_date: '2026-12-25' }, {
    replanReason: 'weak_topic_mastery',
    now: new Date('2026-12-19T06:00:00Z'),
  });

  assert.match(descriptive.whyThisPlan, /Weak topic/i);
  assert.ok(descriptive.days.length >= 1);
  assert.equal(descriptive.days[0].dayLabel, `Day 1 of ${descriptive.days.length}`);
  assert.ok(descriptive.days[0].blocks.every((b) => Boolean(b.goal && b.measurableOutcome)));
  assert.match(describeReplanReason('missed_scheduled_work'), /Behind schedule/i);
});

test('Stage 3 mindmap component and builder enforce hierarchy, search, live fallback, and brand-only export', () => {
  const mindmapView = fs.readFileSync(path.join(ROOT, 'src/components/guide/MindmapView.tsx'), 'utf8');
  assert.match(mindmapView, /LIVE FROM MATERIALS/);
  assert.match(mindmapView, /Expand hierarchy depth/);
  assert.match(mindmapView, /Study this with Lockie/);
  assert.match(mindmapView, /LOCKD\.IN · tapmi-lockd\.in/);
  assert.equal(mindmapView.includes('${studentWatermark}'), false, 'PNG footer must never include personal PII');

  const builder = fs.readFileSync(path.join(ROOT, 'src/lib/guide/mindmap-builder.ts'), 'utf8');
  assert.match(builder, /buildSubjectHierarchicalMindmap/);
  assert.match(builder, /tierDepth/);
  assert.match(builder, /isLiveFallback/);
});
