import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { hasMathContent, normalizeMathDelimiters } from '../../src/lib/markdown/math-normalize.ts';

function hexToRgb(hex) {
  const clean = hex.replace('#', '').trim();
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relLuminance([r, g, b]) {
  const f = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(hexA, hexB) {
  const l1 = relLuminance(hexToRgb(hexA));
  const l2 = relLuminance(hexToRgb(hexB));
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

test('Dark and Light theme AI surface token pairs pass WCAG AA (>= 4.5:1)', () => {
  const css = readFileSync(new URL('../../src/app/globals.css', import.meta.url), 'utf8');
  const darkBlock = css.match(/\[data-theme="dark"\]\s*\{([\s\S]*?)\}/)?.[1] || '';
  const lightBlock = css.match(/:root\s*\{([\s\S]*?)\}/)?.[1] || '';

  const parseVars = (block) => {
    const vars = {};
    for (const m of block.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) {
      vars[m[1]] = m[2];
    }
    return vars;
  };

  const dark = parseVars(darkBlock);
  const light = parseVars(lightBlock);

  for (const bgKey of ['--bg', '--surface', '--surface-2']) {
    for (const fgKey of ['--text', '--blue-on-surface', '--success-text', '--danger-text']) {
      assert.ok(
        contrastRatio(dark[fgKey], dark[bgKey]) >= 4.5,
        `Dark ${fgKey} (${dark[fgKey]}) on ${bgKey} (${dark[bgKey]}) failed AA`,
      );
      assert.ok(
        contrastRatio(light[fgKey], light[bgKey]) >= 4.5,
        `Light ${fgKey} (${light[fgKey]}) on ${bgKey} (${light[bgKey]}) failed AA`,
      );
    }
    assert.ok(
      contrastRatio(dark['--text-2'], dark[bgKey]) >= 4.5,
      `Dark --text-2 (${dark['--text-2']}) on ${bgKey} (${dark[bgKey]}) failed AA`,
    );
  }
  for (const bgKey of ['--bg', '--surface', '--surface-3']) {
    assert.ok(
      contrastRatio(light['--text-2'], light[bgKey]) >= 4.5,
      `Light --text-2 (${light['--text-2']}) on ${bgKey} (${light[bgKey]}) failed AA`,
    );
  }
  assert.ok(contrastRatio(dark['--on-accent'], dark['--accent']) >= 4.5, 'Dark on-accent failed AA');
});

test('Guide & AI chat surfaces never use low-contrast dark-mode text-[var(--blue-strong)]', () => {
  const guideDirPath = fileURLToPath(new URL('../../src/components/guide/', import.meta.url));
  const files = readdirSync(guideDirPath).filter((f) => f.endsWith('.tsx'));
  for (const file of files) {
    const content = readFileSync(join(guideDirPath, file), 'utf8');
    assert.equal(
      content.includes('text-[var(--blue-strong)]'),
      false,
      `${file} must use text-[var(--blue-on-surface)] instead of text-[var(--blue-strong)]`,
    );
  }
  const qEngine = readFileSync(new URL('../../src/components/guide/QuestionInputEngine.tsx', import.meta.url), 'utf8');
  assert.equal(qEngine.includes('bg-white'), false, 'QuestionInputEngine must use theme tokens instead of bg-white');
});

test('Math normalizer handles exact matrix regression fixture and mixed LaTeX delimiters', () => {
  const matrixFixture = 'Given A = \\begin{bmatrix}10&20&30\\\\15&10&25\\end{bmatrix}, find \\det(A).';
  assert.equal(hasMathContent(matrixFixture), true);
  const normalized = normalizeMathDelimiters(matrixFixture);
  assert.match(normalized, /\$\$\n\\begin\{bmatrix\}10&20&30\\\\15&10&25\\end\{bmatrix\}\n\$\$/);

  const mixed = 'Inline \\(\\frac{a}{b}\\) and block \\[x^2 + y^2 = z^2\\] plus $E = mc^2$.';
  const normMixed = normalizeMathDelimiters(mixed);
  assert.match(normMixed, /\$\\frac\{a\}\{b\}\$/);
  assert.match(normMixed, /\$\$\nx\^2 \+ y\^2 = z\^2\n\$\$/);
  assert.match(normMixed, /\$E = mc\^2\$/);

  const inCode = '```tex\n\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}\n```';
  assert.equal(normalizeMathDelimiters(inCode), inCode);
});
