export const BRAND_TOKENS = {
  light: {
    bg: '#F4F6F8',
    surface: '#FFFFFF',
    surface2: '#DCE6EC',
    surface3: '#EBF0F4',
    line: '#B7C8D3',
    lineStrong: '#6D8292',
    text: '#202B36',
    text2: '#5B6B7A',
    text3: '#4E5E6C',
    blueDeco: '#6689A6',
    blue: '#4F7391',
    blueStrong: '#4F7391',
    onBlue: '#FFFFFF',
    blueOnSurface: '#3E5D77',
    amber: '#FF9F1C',
    amberHover: '#E88A00',
    amberSoft: '#FFEACC',
    onAmber: '#202B36',
    amberSoftText: '#202B36',
    amberText: '#8F4F00',
    success: '#2FA67A',
    successText: '#1B7553',
    danger: '#E5484D',
    dangerText: '#C42B30',
    gold: '#7A5200',
    goldBg: '#FFEACC',
  },
  dark: {
    bg: '#151D25',
    surface: '#202B36',
    surface2: '#2A3846',
    surface3: '#314152',
    line: '#3A4A5A',
    lineStrong: '#6A7F94',
    text: '#F4F6F8',
    text2: '#9FB1C0',
    text3: '#90A4B5',
    blueDeco: '#8FB0CB',
    blue: '#8FB0CB',
    blueStrong: '#4F7391',
    onBlue: '#FFFFFF',
    blueOnSurface: '#8FB0CB',
    amber: '#FF9F1C',
    amberHover: '#E88A00',
    amberSoft: '#352C1F',
    onAmber: '#202B36',
    amberSoftText: '#FFE3B3',
    amberText: '#FF9F1C',
    success: '#2FA67A',
    successText: '#5FD1A3',
    danger: '#E5484D',
    dangerText: '#FF8A8E',
    gold: '#FFE3B3',
    goldBg: '#2A251B',
  },
};

export function relativeLuminance(hex) {
  const clean = String(hex).trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Invalid 6-digit hex color: ${hex}`);
  }
  const [r, g, b] = clean.match(/../g).map((part) => {
    const channel = parseInt(part, 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : Math.pow((channel + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foregroundHex, backgroundHex) {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  return +((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2);
}

export function buildContrastMatrix() {
  const checks = [];
  for (const mode of ['light', 'dark']) {
    const t = BRAND_TOKENS[mode];
    const pairs = [
      ['Primary text on background', t.text, t.bg, 4.5],
      ['Primary text on card', t.text, t.surface, 4.5],
      ['Primary text on secondary surface', t.text, t.surface2, 4.5],
      ['Muted text on background', t.text2, t.bg, 4.5],
      ['Muted text on card', t.text2, t.surface, 4.5],
      ['Accessible dim text on secondary surface', t.text3, t.surface2, 4.5],
      ['Readable blue on background', t.blue, t.bg, 4.5],
      ['Readable blue on card', t.blue, t.surface, 4.5],
      ['Readable blue on secondary surface', t.blueOnSurface, t.surface2, 4.5],
      ['White text on blue-strong control', t.onBlue, t.blueStrong, 4.5],
      ['Decorative blue large text/icon on card', t.blueDeco, t.surface, 3.0],
      ['Text on Signal Amber CTA', t.onAmber, t.amber, 4.5],
      ['Text on Signal Amber hover', t.onAmber, t.amberHover, 4.5],
      ['Text on Signal Amber soft badge', t.amberSoftText, t.amberSoft, 4.5],
      ['Amber highlight text on card', t.amberText, t.surface, 4.5],
      ['Success text on card', t.successText, t.surface, 4.5],
      ['Success status indicator on card', t.success, t.surface, 3.0],
      ['Error text on card', t.dangerText, t.surface, 4.5],
      ['Error status indicator on card', t.danger, t.surface, 3.0],
      ['Gold badge text on gold surface', t.gold, t.goldBg, 4.5],
      ['Strong control border on card', t.lineStrong, t.surface, 3.0],
    ];
    for (const [label, fg, bg, minimum] of pairs) {
      const ratio = contrastRatio(fg, bg);
      checks.push({ mode, label, fg, bg, ratio, minimum, pass: ratio >= minimum });
    }
  }
  return checks;
}
