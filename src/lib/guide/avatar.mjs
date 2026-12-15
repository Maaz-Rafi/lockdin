import { LOCKIE_CANONICAL_STATES, LOCKIE_DEFAULT_MANIFEST } from './lockie.mjs';

export const MAX_AVATAR_BYTES = 512 * 1024; // 512 KB
export const MAX_AVATAR_DIMENSION = 1024;
export const MIN_AVATAR_DIMENSION = 64;

export function parseWebpDimensions(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 30) return null;
  // Check RIFF....WEBP magic header
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || webp !== 'WEBP') return null;

  const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (chunk === 'VP8X' && bytes.length >= 30) {
    const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
    const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
    return { width, height };
  }
  if (chunk === 'VP8 ' && bytes.length >= 30) {
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
    const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
    return { width, height };
  }
  if (chunk === 'VP8L' && bytes.length >= 25) {
    if (bytes[20] !== 0x2f) return null;
    const b0 = bytes[21];
    const b1 = bytes[22];
    const b2 = bytes[23];
    const b3 = bytes[24];
    const width = 1 + (((b1 & 0x3f) << 8) | b0);
    const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    return { width, height };
  }
  return null;
}

export function validateAvatarUpload({ filename, mimeType, bytes }) {
  if (mimeType !== 'image/webp') {
    return { ok: false, reason: 'Only image/webp uploads are allowed.' };
  }
  if (typeof filename !== 'string' || !filename.toLowerCase().endsWith('.webp')) {
    return { ok: false, reason: 'Filename must end with .webp.' };
  }
  if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > MAX_AVATAR_BYTES) {
    return { ok: false, reason: 'Avatar file must be under 512 KB.' };
  }
  const dims = parseWebpDimensions(bytes);
  if (!dims) {
    return { ok: false, reason: 'Corrupt or invalid WebP image payload.' };
  }
  if (
    dims.width < MIN_AVATAR_DIMENSION ||
    dims.height < MIN_AVATAR_DIMENSION ||
    dims.width > MAX_AVATAR_DIMENSION ||
    dims.height > MAX_AVATAR_DIMENSION
  ) {
    return { ok: false, reason: 'Avatar dimensions must be between 64px and 1024px.' };
  }
  return { ok: true, ...dims };
}

export function validateAvatarManifest(manifest) {
  const states = manifest?.states;
  if (!states || typeof states !== 'object') {
    return { ok: false, missingStates: [...LOCKIE_CANONICAL_STATES] };
  }
  const missingStates = LOCKIE_CANONICAL_STATES.filter(
    (s) => typeof states[s] !== 'string' || !states[s].trim(),
  );
  return { ok: missingStates.length === 0, missingStates };
}

export function mergeAvatarManifestWithFallback(manifest) {
  const mergedStates = { ...LOCKIE_DEFAULT_MANIFEST.states };
  if (manifest?.states && typeof manifest.states === 'object') {
    for (const state of LOCKIE_CANONICAL_STATES) {
      const val = manifest.states[state];
      if (typeof val === 'string' && val.trim()) {
        mergedStates[state] = val.trim();
      }
    }
  }
  return {
    ...LOCKIE_DEFAULT_MANIFEST,
    ...(manifest && typeof manifest === 'object' ? manifest : {}),
    states: mergedStates,
  };
}
