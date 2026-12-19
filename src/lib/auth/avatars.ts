export interface AvatarPreset {
  key: string;
  label: string;
  imageUrl: string;
}

const AVATAR_LABELS: readonly string[] = [
  'Cool Cat',
  'Lucky Eight',
  'Lo-Fi Ghost',
  'Gold Crown',
  'Boba Cup',
  'Paper Plane',
  'Sleepy Panda',
  'Chill Flamingo',
  'Deal Shades',
  'Neon Controller',
  'Shiba Shades',
  'Study Stack',
  'Ringed Planet',
  'Beat Penguin',
  'Amber Bolt',
  'Study Sprout',
  'Peek Kitty',
  'Ocean Wave',
  'Cosmic Swirl',
  'Happy Cloud',
  'Nap Cat',
  'Dusk Peaks',
  'Cold Brew',
  'Midnight Cat',
  'Headphone Bear',
  'Power Star',
  'Pixel Heart',
  'Sunnie Duck',
  'Glow Tiara',
  'Block Face',
  'Space Explorer',
  'King Frog',
  'Ramen Bowl',
  'Flash Camera',
  'Toadstool',
  'Iced Boba',
  'Dreamy Cat',
  'Melt Smile',
  'Lucky Neko',
  'Focus Flame',
  'Masked Hero',
  'Sunset Palm',
  'Neon Express',
  'Cap Duck',
  'Ruby Heart',
  'Window Plant',
  'Glow Jelly',
  'Cozy Tunes',
  'Campus Kick',
  'Mint Vortex',
  'Sunny Corgi',
  'Home Globe',
  'Sketch Crown',
  'Cool Llama',
  'Retro Shroom',
  'Berry Sip',
  'Box Kitty',
  'Twin Crest',
  'Wildcard',
  'Aura Heart',
];

export const AVATAR_PRESETS: AvatarPreset[] = AVATAR_LABELS.map((label, index) => {
  const num = String(index + 1).padStart(2, '0');
  return {
    key: `lockdin-avatar-${num}`,
    label,
    imageUrl: `/avatars/lockdin-avatar-${num}.webp`,
  };
});

export const AVATAR_PRESET_MAP = new Map(AVATAR_PRESETS.map((p) => [p.key, p]));

export const AVATAR_KEY_RE = /^lockdin-avatar-(0[1-9]|[1-5][0-9]|60)$/;

export function isValidAvatarKey(value: unknown): value is string {
  return typeof value === 'string' && AVATAR_KEY_RE.test(value.trim());
}

export function defaultAvatarKeyForSeed(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const idx = (Math.abs(hash) % AVATAR_PRESETS.length) + 1;
  return `lockdin-avatar-${String(idx).padStart(2, '0')}`;
}

export function resolveAvatarPreset(key: string | null | undefined, fallbackSeed = 'lockdin'): AvatarPreset {
  if (key && AVATAR_PRESET_MAP.has(key)) {
    return AVATAR_PRESET_MAP.get(key)!;
  }
  const fallbackKey = defaultAvatarKeyForSeed(fallbackSeed);
  return AVATAR_PRESET_MAP.get(fallbackKey) ?? AVATAR_PRESETS[0];
}
