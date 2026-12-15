export const LOCKIE_CANONICAL_STATES = [
  'idle',
  'greeting',
  'thinking',
  'working',
  'talking',
  'pointing',
  'thumbsup',
  'celebrating',
  'concerned',
  'sleeping',
  'focused',
];

export const LOCKIE_VARIANTS = [
  ...LOCKIE_CANONICAL_STATES,
  'logo',
  'fullbody-front',
  'fullbody-three-quarter',
  'fullbody-side',
];

export const LOCKIE_DEFAULT_MANIFEST = {
  name: 'Lockie',
  states: {
    idle: 'lockie-idle.webp',
    greeting: 'lockie-happy.webp',
    thinking: 'lockie-thinking.webp',
    working: 'lockie-focused.webp',
    talking: 'lockie-talking.webp',
    pointing: 'lockie-pointing.webp',
    thumbsup: 'lockie-thumbsup.webp',
    celebrating: 'lockie-hyped.webp',
    concerned: 'lockie-concerned.webp',
    sleeping: 'lockie-smirk.webp',
    focused: 'lockie-focused.webp',
  },
  extras: {
    logo: 'lockie-logo.webp',
    fullbody: [
      'lockie-fullbody-front.webp',
      'lockie-fullbody-three-quarter.webp',
      'lockie-fullbody-side.webp',
    ],
  },
};

export const LOCKIE_NATIVE_DIMENSIONS = {
  'lockie-idle.webp': { width: 289, height: 271 },
  'lockie-happy.webp': { width: 287, height: 277 },
  'lockie-thinking.webp': { width: 276, height: 291 },
  'lockie-focused.webp': { width: 340, height: 291 },
  'lockie-talking.webp': { width: 305, height: 270 },
  'lockie-pointing.webp': { width: 365, height: 295 },
  'lockie-thumbsup.webp': { width: 305, height: 298 },
  'lockie-hyped.webp': { width: 334, height: 282 },
  'lockie-concerned.webp': { width: 291, height: 298 },
  'lockie-smirk.webp': { width: 272, height: 297 },
  'lockie-logo.webp': { width: 311, height: 221 },
  'lockie-fullbody-front.webp': { width: 177, height: 449 },
  'lockie-fullbody-three-quarter.webp': { width: 176, height: 448 },
  'lockie-fullbody-side.webp': { width: 158, height: 450 },
};

const ALT_BY_STATE = {
  idle: 'Lockie mascot resting calmly',
  greeting: 'Lockie mascot waving warmly in greeting',
  thinking: 'Lockie mascot thoughtfully considering your study question',
  working: 'Lockie mascot focused at work',
  talking: 'Lockie mascot explaining study concepts',
  pointing: 'Lockie mascot pointing toward your next study mission',
  thumbsup: 'Lockie mascot giving an encouraging thumbs up',
  celebrating: 'Lockie mascot celebrating your milestone',
  concerned: 'Lockie mascot looking concerned to flag an issue',
  sleeping: 'Lockie mascot taking a quiet rest',
  focused: 'Lockie mascot in deep focus mode',
  logo: 'Lockie emblem',
  'fullbody-front': 'Lockie full-body illustration standing front-facing',
  'fullbody-three-quarter': 'Lockie full-body illustration standing three-quarter view',
  'fullbody-side': 'Lockie full-body illustration in side profile',
};

export function resolveLockieAsset(state = 'idle', manifest = LOCKIE_DEFAULT_MANIFEST, requestedWidth = 180) {
  const safeState = LOCKIE_VARIANTS.includes(state) ? state : 'idle';
  let fileName = manifest?.states?.[safeState];
  if (!fileName) {
    if (safeState === 'logo') fileName = manifest?.extras?.logo;
    else if (safeState === 'fullbody-front') fileName = manifest?.extras?.fullbody?.[0];
    else if (safeState === 'fullbody-three-quarter') fileName = manifest?.extras?.fullbody?.[1];
    else if (safeState === 'fullbody-side') fileName = manifest?.extras?.fullbody?.[2];
  }
  const resolvedFile = typeof fileName === 'string' && fileName.endsWith('.webp') ? fileName : null;
  const native = resolvedFile ? LOCKIE_NATIVE_DIMENSIONS[resolvedFile] ?? { width: 280, height: 280 } : { width: 280, height: 280 };
  const clampedWidth = Math.max(48, Math.min(Math.round(Number(requestedWidth) || 180), native.width));
  const clampedHeight = Math.max(48, Math.round((clampedWidth * native.height) / native.width));
  return {
    state: safeState,
    fileName: resolvedFile,
    src: resolvedFile ? `/lockie/${resolvedFile}` : null,
    nativeWidth: native.width,
    nativeHeight: native.height,
    width: clampedWidth,
    height: clampedHeight,
    preload: safeState === 'idle',
    alt: ALT_BY_STATE[safeState] || 'Lockie study guide mascot',
  };
}

export function resolveLockieMotion({ prefersReducedMotion, motionIntensity = 'full', isVisible = true }) {
  if (prefersReducedMotion || motionIntensity === 'off' || motionIntensity === 'reduced' || !isVisible) {
    return {
      allowAmbientLoop: false,
      allowTilt: false,
      allowParticles: false,
      crossFadeMs: prefersReducedMotion || motionIntensity === 'off' ? 120 : 180,
    };
  }
  return {
    allowAmbientLoop: true,
    allowTilt: true,
    allowParticles: true,
    crossFadeMs: 210,
  };
}
