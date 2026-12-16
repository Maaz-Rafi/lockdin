import 'server-only';
import sharp from 'sharp';
import {
  detectAllowedRasterMime,
  looksLikeTextOrSvgPayload,
  MAX_AVATAR_UPLOAD_BYTES,
} from './avatar-validation.mjs';

export { MAX_AVATAR_UPLOAD_BYTES, detectAllowedRasterMime, looksLikeTextOrSvgPayload };

export async function sanitizeAndNormalizeAvatar(rawBytes: Uint8Array): Promise<Buffer> {
  if (!rawBytes.length || rawBytes.length > MAX_AVATAR_UPLOAD_BYTES) {
    throw new Error('Choose a PNG, JPEG, or WebP image under 2 MB.');
  }
  if (looksLikeTextOrSvgPayload(rawBytes)) {
    throw new Error('SVG and HTML files are not permitted for profile avatars.');
  }
  const detectedMime = detectAllowedRasterMime(rawBytes);
  if (!detectedMime) {
    throw new Error('Only verified PNG, JPEG, or WebP images are allowed.');
  }

  // Re-encode with sharp into 256x256 centered square WebP; strips EXIF/XMP/ICC metadata automatically
  return sharp(rawBytes, { limitInputPixels: 16_777_216 })
    .rotate()
    .resize(256, 256, { fit: 'cover', position: 'centre' })
    .webp({ quality: 84 })
    .toBuffer();
}
