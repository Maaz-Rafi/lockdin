import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  MAX_WATERMARK_PDF_BYTES,
  WATERMARK_CACHE_BUCKET,
  buildPdfFooterText,
  buildPreviewWatermarkSvg,
  buildWatermarkCachePath,
  deriveStudentCacheHash,
  isPdfPayload,
} from '../../src/lib/learning/watermarks.mjs';

test('cache paths isolate different students, versions, and IST days without leaking PII', () => {
  const fixedDate = new Date('2026-12-15T10:00:00Z');
  const p1 = buildWatermarkCachePath({
    sourceBucket: 'learning-originals',
    sourceId: 'res-1',
    versionOrChecksum: 'chk-abc',
    studentId: '11111111-1111-4111-8111-111111111111',
    secret: 'test-secret',
    now: fixedDate,
  });
  const p2 = buildWatermarkCachePath({
    sourceBucket: 'learning-originals',
    sourceId: 'res-1',
    versionOrChecksum: 'chk-abc',
    studentId: '22222222-2222-4222-8222-222222222222',
    secret: 'test-secret',
    now: fixedDate,
  });
  const p3 = buildWatermarkCachePath({
    sourceBucket: 'learning-originals',
    sourceId: 'res-1',
    versionOrChecksum: 'chk-def',
    studentId: '11111111-1111-4111-8111-111111111111',
    secret: 'test-secret',
    now: fixedDate,
  });

  assert.notEqual(p1, p2);
  assert.notEqual(p1, p3);
  assert.equal(p1.includes('11111111'), false);
  assert.equal(p1.endsWith('/2026-12-15.pdf'), true);
  assert.equal(
    deriveStudentCacheHash('11111111-1111-4111-8111-111111111111', 'test-secret'),
    deriveStudentCacheHash('11111111-1111-4111-8111-111111111111', 'test-secret'),
  );
  assert.equal(WATERMARK_CACHE_BUCKET, 'learning-watermarked');
  assert.equal(MAX_WATERMARK_PDF_BYTES, 52_428_800);
});

test('footer text and SVG preview watermark embed expected identity details safely', () => {
  const footer = buildPdfFooterText({
    studentName: 'Aanya   Sharma',
    studentEmail: 'aanya@tapmi.edu.in',
    accessDateIst: '15 Dec 2026',
  });
  assert.equal(footer, 'Downloaded by Aanya Sharma · aanya@tapmi.edu.in · 15 Dec 2026 · tapmi-lockd.in');

  const svg = buildPreviewWatermarkSvg({
    width: 1200,
    height: 1600,
    studentName: '<Aanya & Co>',
    accessDateIst: '15 Dec 2026',
  });
  assert.match(svg, /LOCKD\.IN · &lt;Aanya &amp; Co&gt; · 15 Dec 2026/);
  assert.match(svg, /fill-opacity="0\.105"/);
  assert.equal(svg.includes('<Aanya & Co>'), false);
});

test('isPdfPayload checks MIME, filename, and PDF magic bytes', () => {
  assert.equal(isPdfPayload('application/pdf', 'notes.pdf', Buffer.from('%PDF-1.7')), true);
  assert.equal(isPdfPayload('application/octet-stream', 'blob.bin', Buffer.from('%PDF-1.7')), true);
  assert.equal(isPdfPayload('application/octet-stream', 'notes.docx', Buffer.from('PK\x03\x04')), false);
  assert.equal(isPdfPayload('text/plain', 'readme.txt', Buffer.from('not-pdf')), false);
});

test('document watermarks migration configures private cache bucket and service-only backfill table', () => {
  const sql = readFileSync('supabase/migrations/20261215000004_document_watermarks.sql', 'utf8');
  assert.match(sql, /VALUES\s*\('learning-watermarked',\s*'learning-watermarked',\s*false\)/i);
  assert.match(sql, /CREATE POLICY watermark_backfill_no_client_access[\s\S]*USING\s*\(false\)/i);
});

test('download and preview handlers fail closed and never expose clean original PDFs', () => {
  const watermarkServer = readFileSync('src/lib/learning/watermarks-server.ts', 'utf8');
  assert.match(watermarkServer, /WATERMARK_UNAVAILABLE/);
  assert.match(watermarkServer, /notes_download/);
  assert.match(watermarkServer, /MAX_WATERMARK_PDF_BYTES/);

  const filesTs = readFileSync('src/lib/learning/files.ts', 'utf8');
  assert.match(filesTs, /serveWatermarkedPdf/);
  assert.match(filesTs, /applyPreviewWatermarkToImageBuffer/);

  const syllabusTs = readFileSync('src/lib/learning/syllabus-documents.ts', 'utf8');
  assert.match(syllabusTs, /serveWatermarkedPdf/);

  const rescueRoute = readFileSync('src/app/api/student/rescue/route.ts', 'utf8');
  assert.match(rescueRoute, /serveWatermarkedPdf/);
  assert.match(rescueRoute, /applyPreviewWatermarkToImageBuffer/);
});

test('privacy policy discloses activity previews, retention, and personalized watermarks', () => {
  const privacy = readFileSync('src/app/privacy/page.tsx', 'utf8');
  assert.match(privacy, /Personalized document watermarks/i);
  assert.match(privacy, /Administrator Activity Tracking/i);
  assert.match(privacy, /120 characters/i);
  assert.match(privacy, /180-day/i);
});
