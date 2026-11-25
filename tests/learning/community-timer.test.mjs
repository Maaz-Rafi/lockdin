import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {remainingStudySeconds} from '../../src/lib/hub/timer.mjs';

test('shared timer uses the canonical server deadline and preserves paused remaining time',()=>{
  assert.equal(remainingStudySeconds({state:'running',endsAt:'2026-11-25T12:00:10.000Z',remainingSeconds:600},Date.parse('2026-11-25T12:00:02.100Z')),8);
  assert.equal(remainingStudySeconds({state:'running',endsAt:'2026-11-25T12:00:00.000Z',remainingSeconds:600},Date.parse('2026-11-25T12:00:01.000Z')),0);
  assert.equal(remainingStudySeconds({state:'paused',endsAt:null,remainingSeconds:127},Date.now()),127);
  assert.equal(remainingStudySeconds({state:'idle',endsAt:null,remainingSeconds:0},Date.now()),0);
  assert.equal(remainingStudySeconds(null,Date.now()),0);
});

test('timer database RPCs fail closed and are callable only by the service role',async()=>{
  const sql=await readFile(new URL('../../supabase/migrations/20261125120000_study_room_authoritative_timer.sql',import.meta.url),'utf8');
  assert.match(sql,/lockdin_private\.hub_can_read\(p_student,p_space\)/);
  assert.match(sql,/room\.owner_id IS DISTINCT FROM p_student/);
  assert.match(sql,/REVOKE ALL ON FUNCTION public\.hub_room_timer\(uuid,uuid\),public\.hub_room_timer_change\(uuid,uuid,text,integer\) FROM public,anon,authenticated/);
  assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.hub_room_timer\(uuid,uuid\),public\.hub_room_timer_change\(uuid,uuid,text,integer\) TO service_role/);
  assert.match(sql,/timer_ends_at=at\+make_interval\(secs=>p_duration\)/);
  assert.match(sql,/timer_ends_at=at\+make_interval\(secs=>room\.timer_remaining_seconds\)/);
});

test('Community message edit remains owner-only, bounded, persisted and excludes polls',async()=>{
  const [source,ui]=await Promise.all([
    readFile(new URL('../../src/lib/hub/actions.ts',import.meta.url),'utf8'),
    readFile(new URL('../../src/components/hub/Messages.tsx',import.meta.url),'utf8'),
  ]);
  assert.match(source,/if \(message\.author_id!==student_id\) throw new LearningError\(403,'Only the author can edit this message\.'/);
  assert.match(source,/if \(message\.poll_options\) throw new LearningError\(400,'Poll messages cannot be edited\.'/);
  assert.match(source,/rateLimit\(db,`hub-edit:\$\{student_id\}`,30,60\)/);
  assert.match(source,/update\(\{body,edited_at:new Date\(\)\.toISOString\(\)\}\)/);
  assert.match(ui,/setEditing\(true\)/);
});

test('Realtime client keeps private topics authenticated and exposes reconnect states',async()=>{
  const source=await readFile(new URL('../../src/components/updates/realtime.ts',import.meta.url),'utf8');
  assert.match(source,/client\.channel\(topic,\{config:\{private:true\}\}\)/);
  assert.ok(source.indexOf('setAuth(data.session.access_token)')<source.indexOf("channel.on('broadcast'"));
  assert.match(source,/next==='SUBSCRIBED'/);
  assert.match(source,/next==='CHANNEL_ERROR'\|\|next==='TIMED_OUT'/);
  assert.match(source,/subscription\.unsubscribe\(\)/);
  assert.match(source,/client\.removeChannel\(channel\)/);
});
