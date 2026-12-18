import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildSafeYouTubeLinks,
  extractYouTubeVideoId,
  getYouTubeApiStatus,
} from '../../src/lib/guide/video-utils.mjs';

const ROOT = process.cwd();

test('Stage 5: YouTube URL extractor accepts valid https YouTube links and rejects unsafe URLs', () => {
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12s'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/abcDEF12345'), 'abcDEF12345');
  assert.equal(extractYouTubeVideoId('https://m.youtube.com/shorts/xyz98765432'), 'xyz98765432');
  assert.equal(extractYouTubeVideoId('http://www.youtube.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(extractYouTubeVideoId('https://evil.example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(extractYouTubeVideoId('javascript:alert(1)'), null);

  const safe = buildSafeYouTubeLinks('dQw4w9WgXcQ');
  assert.deepEqual(safe, {
    watchUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  });
});

test('Stage 5: YouTube Data API search degrades cleanly when YOUTUBE_DATA_API_KEY is absent', () => {
  const prev = process.env.YOUTUBE_DATA_API_KEY;
  try {
    delete process.env.YOUTUBE_DATA_API_KEY;
    const status = getYouTubeApiStatus();
    assert.equal(status.configured, false);
    assert.match(status.message, /curated YouTube URLs/i);
  } finally {
    if (prev !== undefined) process.env.YOUTUBE_DATA_API_KEY = prev;
  }
});

test('Stage 5: migration enforces approved student read-only RLS and excludes drafts from students', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261222000005_memory_lab_videos_and_registry.sql'),
    'utf8',
  );
  assert.match(sql, /CREATE POLICY memory_aids_approved_student_read[\s\S]*status = 'approved'/);
  assert.match(sql, /CREATE POLICY video_recommendations_approved_student_read[\s\S]*status = 'approved'/);
  assert.match(sql, /REVOKE ALL ON public\.memory_aids FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /REVOKE ALL ON public\.video_recommendations FROM PUBLIC, anon, authenticated/);
});

test('Stage 5: central capability registry is shared across agent & site assistant with allowlist + auth + scope', () => {
  const regSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/capability-registry.ts'), 'utf8');
  const agentSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/agent.ts'), 'utf8');
  const siteSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/site-assistant.ts'), 'utf8');

  assert.match(regSrc, /ALLOWLISTED_CAPABILITY_NAMES\.has/);
  assert.match(regSrc, /get_memory_trick/);
  assert.match(regSrc, /get_video/);
  assert.match(regSrc, /getEffectiveStudentSemester/);
  assert.match(regSrc, /capability:\$\{capabilityName\}/);

  assert.match(agentSrc, /CAPABILITY_OPENAI_TOOLS/);
  assert.match(agentSrc, /executeRegisteredCapability/);
  assert.match(siteSrc, /executeRegisteredCapability/);
  assert.match(siteSrc, /'\/memory-lab'/);
  assert.match(siteSrc, /'\/watch'/);
});
