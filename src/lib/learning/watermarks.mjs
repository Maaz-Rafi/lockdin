import { createHash } from 'node:crypto';

export const WATERMARK_CACHE_BUCKET = 'learning-watermarked';
export const BRAND_WATERMARK_VERSION = 'brand-v2';
export const MAX_WATERMARK_PDF_BYTES = 52_428_800; // 50 MB

export function buildBrandFooterText() {
  return 'LOCKD.IN · tapmi-lockd.in';
}

/**
 * Builds deterministic non-PII brand watermark cache key inside `learning-watermarked`.
 */
export function buildBrandWatermarkCachePath({
  sourceBucket,
  sourceId,
  versionOrChecksum,
  extension = 'pdf',
  watermarkVersion = BRAND_WATERMARK_VERSION,
}) {
  const safeSegment = (value) =>
    String(value || '')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80) || 'default';
  const ext = safeSegment(extension).replace(/^\.+/, '');
  return `brand/${safeSegment(watermarkVersion)}/${safeSegment(sourceBucket)}/${safeSegment(sourceId)}/${safeSegment(versionOrChecksum)}.${ext}`;
}

export function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export function isPdfPayload(mime, fileName, bytes) {
  const lower = String(fileName || '').toLowerCase();
  const hasMagic =
    bytes &&
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d;
  if (bytes) return Boolean(hasMagic);
  return mime === 'application/pdf' || lower.endsWith('.pdf');
}

export function resolveStampFormat(mimeType, fileName, fileKind) {
  const lower = String(fileName || '').toLowerCase();
  const kind = String(fileKind || '').toLowerCase();
  if (kind === 'pdf' || lower.endsWith('.pdf') || mimeType === 'application/pdf') return 'pdf';
  if (kind === 'pptx' || lower.endsWith('.pptx')) return 'pptx';
  if (kind === 'docx' || lower.endsWith('.docx')) return 'docx';
  if (kind === 'xlsx' || lower.endsWith('.xlsx')) return 'xlsx';
  if (
    kind === 'png' ||
    kind === 'jpeg' ||
    kind === 'jpg' ||
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg')
  ) {
    return 'image';
  }
  return null;
}
