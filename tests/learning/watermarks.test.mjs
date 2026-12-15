import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  BRAND_WATERMARK_VERSION,
  MAX_WATERMARK_PDF_BYTES,
  WATERMARK_CACHE_BUCKET,
  buildBrandFooterText,
  buildBrandWatermarkCachePath,
  isPdfPayload,
  resolveStampFormat,
} from '../../src/lib/learning/watermarks.mjs';
import { canDownloadResource } from '../../src/lib/learning/materials.mjs';

test('brand cache paths key by checksum and format with zero student PII', () => {
  const p1 = buildBrandWatermarkCachePath({
    sourceBucket: 'learning-originals',
    sourceId: 'res-1',
    versionOrChecksum: 'chk-abc',
    extension: 'pdf',
  });
  const p2 = buildBrandWatermarkCachePath({
    sourceBucket: 'learning-originals',
    sourceId: 'res-1',
    versionOrChecksum: 'chk-def',
    extension: 'pdf',
  });

  assert.notEqual(p1, p2);
  assert.match(p1, new RegExp(`^brand/${BRAND_WATERMARK_VERSION}/`));
  assert.equal(p1.endsWith('.pdf'), true);
  assert.equal(WATERMARK_CACHE_BUCKET, 'learning-watermarked');
  assert.equal(MAX_WATERMARK_PDF_BYTES, 52_428_800);
});

test('brand footer and format resolver contain LOCKD.IN branding without personal identity', () => {
  const footer = buildBrandFooterText();
  assert.equal(footer, 'LOCKD.IN · tapmi-lockd.in');
  assert.equal(resolveStampFormat('application/pdf', 'a.pdf', 'pdf'), 'pdf');
  assert.equal(resolveStampFormat('', 'slides.pptx', 'pptx'), 'pptx');
  assert.equal(resolveStampFormat('', 'notes.docx', 'docx'), 'docx');
  assert.equal(resolveStampFormat('', 'sheet.xlsx', 'xlsx'), 'xlsx');
  assert.equal(resolveStampFormat('image/png', 'diagram.png', 'png'), 'image');
});

test('canonical download permission defaults uploaded files to downloadable while preserving premium & admin overrides', () => {
  const prof = {
    category: 'professor',
    status: 'published',
    file_kind: 'pdf',
    active_version_id: 'v1',
    distribution_approved: true,
    download_enabled: true,
  };
  assert.equal(canDownloadResource(prof, false), true);
  assert.equal(canDownloadResource({ ...prof, download_enabled: false }, true), false);

  const premium = {
    category: 'premium_lockdin',
    status: 'published',
    file_kind: 'pdf',
    active_version_id: 'v2',
    distribution_approved: true,
    requires_subscription: true,
    download_enabled: true,
  };
  assert.equal(canDownloadResource(premium, false), false);
  assert.equal(canDownloadResource(premium, true), true);
  assert.equal(canDownloadResource({ ...premium, file_kind: 'link' }, true), false);
});

test('isPdfPayload checks MIME, filename, and PDF magic bytes', () => {
  assert.equal(isPdfPayload('application/pdf', 'notes.pdf', Buffer.from('%PDF-1.7')), true);
  assert.equal(isPdfPayload('application/octet-stream', 'blob.bin', Buffer.from('%PDF-1.7')), true);
  assert.equal(isPdfPayload('application/octet-stream', 'notes.docx', Buffer.from('PK\x03\x04')), false);
});

test('download and preview handlers enforce clean previews and fail-closed brand downloads', () => {
  const watermarkServer = readFileSync('src/lib/learning/watermarks-server.ts', 'utf8');
  assert.match(watermarkServer, /WATERMARK_UNAVAILABLE/);
  assert.match(watermarkServer, /notes_download/);
  assert.match(watermarkServer, /MAX_WATERMARK_PDF_BYTES/);

  const filesTs = readFileSync('src/lib/learning/files.ts', 'utf8');
  assert.match(filesTs, /serveWatermarkedDownload/);
  assert.equal(filesTs.includes('applyPreviewWatermarkToImageBuffer'), false);

  const syllabusTs = readFileSync('src/lib/learning/syllabus-documents.ts', 'utf8');
  assert.match(syllabusTs, /serveWatermarkedPdf/);

  const rescueRoute = readFileSync('src/app/api/student/rescue/route.ts', 'utf8');
  assert.match(rescueRoute, /serveWatermarkedPdf/);
  assert.equal(rescueRoute.includes('applyPreviewWatermarkToImageBuffer'), false);
});
