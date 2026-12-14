import { createHash, createHmac } from 'node:crypto';

export const WATERMARK_CACHE_BUCKET = 'learning-watermarked';
export const MAX_WATERMARK_PDF_BYTES = 52_428_800; // 50 MB

export function formatIstAccessDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(now);
}

export function formatIstDateKey(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

export function escapeSvgText(value) {
  return String(value ?? '').replace(
    /[<>&"']/g,
    (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[ch] || ch,
  );
}

/**
 * Derives an opaque HMAC student token for private cache keys so student PII
 * never appears in storage paths or logs, and cached PDFs are strictly isolated per student.
 */
export function deriveStudentCacheHash(studentId, secret) {
  const hmacSecret = String(secret || 'lockdin-watermark-key');
  return createHmac('sha256', hmacSecret)
    .update(`watermark-cache:v1:${String(studentId)}`)
    .digest('hex')
    .slice(0, 32);
}

/**
 * Builds deterministic student + date + source-version cache key inside `learning-watermarked`.
 */
export function buildWatermarkCachePath({
  sourceBucket,
  sourceId,
  versionOrChecksum,
  studentId,
  secret,
  now = new Date(),
}) {
  const safeSegment = (value) =>
    String(value || '')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80) || 'default';
  const studentHash = deriveStudentCacheHash(studentId, secret);
  const dateKey = formatIstDateKey(now);
  return `${safeSegment(sourceBucket)}/${safeSegment(sourceId)}/${safeSegment(versionOrChecksum)}/${studentHash}/${dateKey}.pdf`;
}

export function buildPdfFooterText({ studentName, studentEmail, accessDateIst }) {
  const cleanName = String(studentName || 'Student').replace(/\s+/g, ' ').trim().slice(0, 60);
  const cleanEmail = String(studentEmail || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  return `Downloaded by ${cleanName} · ${cleanEmail} · ${accessDateIst} · tapmi-lockd.in`;
}

export function buildPreviewWatermarkSvg({ width, height, studentName, accessDateIst }) {
  const safeW = Math.max(200, Number(width) || 1600);
  const safeH = Math.max(200, Number(height) || 2000);
  const text = escapeSvgText(`LOCKD.IN · ${String(studentName || 'Student').slice(0, 36)} · ${accessDateIst}`);
  const fontSize = Math.max(15, Math.min(28, Math.round(Math.min(safeW, safeH) / 48)));
  const footerSize = Math.max(13, Math.min(20, Math.round(safeW / 64)));
  const colPositions = [0.06, 0.50];
  const rowPositions = [0.18, 0.48, 0.78];

  const tiles = [];
  for (const ry of rowPositions) {
    for (const rx of colPositions) {
      const x = Math.round(safeW * rx);
      const y = Math.round(safeH * ry);
      tiles.push(
        `<text x="${x}" y="${y}" transform="rotate(-28 ${x} ${y})">${text}</text>`,
      );
    }
  }

  return `<svg width="${safeW}" height="${safeH}" xmlns="http://www.w3.org/2000/svg">` +
    `<g fill="#202B36" fill-opacity="0.105" font-family="sans-serif" font-weight="600" font-size="${fontSize}">${tiles.join('')}</g>` +
    `<text x="24" y="${safeH - 20}" fill="#202B36" fill-opacity="0.34" font-family="sans-serif" font-weight="600" font-size="${footerSize}">${text}</text>` +
    `</svg>`;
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
  return hasMagic || mime === 'application/pdf' || lower.endsWith('.pdf');
}
