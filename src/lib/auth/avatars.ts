export interface AvatarPreset {
  key: string;
  label: string;
  bgStart: string;
  bgEnd: string;
  faceBg: string;
  accent: string;
  motif: 'bolt' | 'star' | 'flame' | 'headphones' | 'cap' | 'crown' | 'coin' | 'moon' | 'heart' | 'spark' | 'book' | 'rocket' | 'wink' | 'glasses' | 'ears' | 'beanie';
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { key: 'lockdin-avatar-01', label: 'Spark Lock', bgStart: '#FFE082', bgEnd: '#FFCA28', faceBg: '#FB8C00', accent: '#FFFFFF', motif: 'bolt' },
  { key: 'lockdin-avatar-02', label: 'Star Gaze', bgStart: '#C5D8E8', bgEnd: '#A9C4DA', faceBg: '#4F7391', accent: '#FFD54F', motif: 'star' },
  { key: 'lockdin-avatar-03', label: 'Ember Focus', bgStart: '#FFCCBC', bgEnd: '#FFAB91', faceBg: '#F4511E', accent: '#FFE082', motif: 'flame' },
  { key: 'lockdin-avatar-04', label: 'Audio Grind', bgStart: '#CFDCE6', bgEnd: '#B0C4D4', faceBg: '#4F7391', accent: '#FF9F1C', motif: 'headphones' },
  { key: 'lockdin-avatar-05', label: 'Topper Cap', bgStart: '#D1C4E9', bgEnd: '#B39DDB', faceBg: '#5E35B1', accent: '#FFD54F', motif: 'cap' },
  { key: 'lockdin-avatar-06', label: 'Quiz Crown', bgStart: '#DCE7F0', bgEnd: '#C1D4E3', faceBg: '#202B36', accent: '#FF9F1C', motif: 'crown' },
  { key: 'lockdin-avatar-07', label: 'Mint Scholar', bgStart: '#C8E6C9', bgEnd: '#A5D6A7', faceBg: '#388E3C', accent: '#FFE082', motif: 'coin' },
  { key: 'lockdin-avatar-08', label: 'Night Owl', bgStart: '#C7D3DF', bgEnd: '#A4B8CA', faceBg: '#263238', accent: '#FFD54F', motif: 'moon' },
  { key: 'lockdin-avatar-09', label: 'Peer Supporter', bgStart: '#F8BBD0', bgEnd: '#F48FB1', faceBg: '#D81B60', accent: '#FFFFFF', motif: 'heart' },
  { key: 'lockdin-avatar-10', label: 'Lagoon Spark', bgStart: '#B2DFDB', bgEnd: '#80CBC4', faceBg: '#00897B', accent: '#FFE082', motif: 'spark' },
  { key: 'lockdin-avatar-11', label: 'Vault Keeper', bgStart: '#C2D6E6', bgEnd: '#9DBAD1', faceBg: '#4F7391', accent: '#FF9F1C', motif: 'book' },
  { key: 'lockdin-avatar-12', label: 'Launch Pass', bgStart: '#FFD9C2', bgEnd: '#FFB894', faceBg: '#FF5722', accent: '#FFE082', motif: 'rocket' },
  { key: 'lockdin-avatar-13', label: 'Chill Wink', bgStart: '#FFE6A8', bgEnd: '#FFD070', faceBg: '#F9A825', accent: '#202B36', motif: 'wink' },
  { key: 'lockdin-avatar-14', label: 'Case Analyst', bgStart: '#D6E2EC', bgEnd: '#BDCFD9', faceBg: '#4F7391', accent: '#FF9F1C', motif: 'glasses' },
  { key: 'lockdin-avatar-15', label: 'Curious Mind', bgStart: '#D7CCF2', bgEnd: '#C1B0EB', faceBg: '#7E57C2', accent: '#FFD54F', motif: 'ears' },
  { key: 'lockdin-avatar-16', label: 'Campus Beanie', bgStart: '#C5D8E6', bgEnd: '#A9C4D8', faceBg: '#375A76', accent: '#FF8A65', motif: 'beanie' },
];

export const AVATAR_PRESET_MAP = new Map(AVATAR_PRESETS.map((p) => [p.key, p]));

export const AVATAR_KEY_RE = /^lockdin-avatar-(0[1-9]|1[0-6])$/;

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
