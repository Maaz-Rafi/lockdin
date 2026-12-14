import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { BRAND_TOKENS, buildContrastMatrix } from '../../src/lib/theme/palette.mjs';

test('brand color tokens match exact light/dark specification and have zero WCAG AA contrast failures', () => {
  assert.equal(BRAND_TOKENS.light.bg, '#F4F6F8');
  assert.equal(BRAND_TOKENS.light.surface, '#FFFFFF');
  assert.equal(BRAND_TOKENS.light.surface2, '#DCE6EC');
  assert.equal(BRAND_TOKENS.light.line, '#B7C8D3');
  assert.equal(BRAND_TOKENS.light.text, '#202B36');
  assert.equal(BRAND_TOKENS.light.text2, '#5B6B7A');
  assert.equal(BRAND_TOKENS.light.blueDeco, '#6689A6');
  assert.equal(BRAND_TOKENS.light.blueStrong, '#4F7391');
  assert.equal(BRAND_TOKENS.light.amber, '#FF9F1C');
  assert.equal(BRAND_TOKENS.light.amberHover, '#E88A00');
  assert.equal(BRAND_TOKENS.light.amberSoft, '#FFEACC');
  assert.equal(BRAND_TOKENS.light.onAmber, '#202B36');

  assert.equal(BRAND_TOKENS.dark.bg, '#151D25');
  assert.equal(BRAND_TOKENS.dark.surface, '#202B36');
  assert.equal(BRAND_TOKENS.dark.surface2, '#2A3846');
  assert.equal(BRAND_TOKENS.dark.line, '#3A4A5A');
  assert.equal(BRAND_TOKENS.dark.text, '#F4F6F8');
  assert.equal(BRAND_TOKENS.dark.text2, '#9FB1C0');
  assert.equal(BRAND_TOKENS.dark.blue, '#8FB0CB');
  assert.equal(BRAND_TOKENS.dark.blueStrong, '#4F7391');
  assert.equal(BRAND_TOKENS.dark.amber, '#FF9F1C');
  assert.equal(BRAND_TOKENS.dark.onAmber, '#202B36');

  const matrix = buildContrastMatrix();
  const failures = matrix.filter((row) => !row.pass);
  assert.deepEqual(failures, [], `Contrast failures: ${JSON.stringify(failures)}`);
});

test('globals.css defines the new brand palette without old mint/green brand tokens', () => {
  const css = readFileSync('src/app/globals.css', 'utf8');
  for (const hex of ['#F4F6F8', '#DCE6EC', '#B7C8D3', '#202B36', '#5B6B7A', '#6689A6', '#4F7391', '#FF9F1C', '#E88A00', '#FFEACC', '#151D25', '#2A3846', '#3A4A5A', '#9FB1C0', '#8FB0CB', '#2FA67A', '#E5484D']) {
    assert.ok(css.toUpperCase().includes(hex), `Expected ${hex} in globals.css`);
  }
  for (const oldHex of ['#0B1514', '#FBF6EA', '#3FD0A6', '#046E63', '#94DD8B', '#04201B', '#0B2B27']) {
    assert.equal(css.toUpperCase().includes(oldHex), false, `Found old token ${oldHex} in globals.css`);
  }
});

test('pre-paint theme script follows OS preference on first visit, migrates legacy system value, and honors manual override', () => {
  const src = readFileSync('src/components/theme/ThemeProvider.tsx', 'utf8');
  const match = src.match(/export const THEME_INIT_SCRIPT = `([\s\S]*?)`;/);
  assert.ok(match, 'THEME_INIT_SCRIPT must exist');
  const scriptBody = match[1].replace(/\$\{THEME_STORAGE_KEY\}/g, 'lockdin-theme');

  function runScript(initialStored, prefersLight) {
    const store = new Map(initialStored !== undefined ? [['lockdin-theme', initialStored]] : []);
    const attrs = new Map();
    const metaAttrs = new Map();
    const sandbox = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        removeItem: (k) => store.delete(k),
      },
      window: {
        matchMedia: () => ({ matches: prefersLight }),
      },
      document: {
        documentElement: {
          setAttribute: (k, v) => attrs.set(k, v),
          style: { colorScheme: '' },
        },
        querySelector: () => ({
          setAttribute: (k, v) => metaAttrs.set(k, v),
        }),
      },
    };
    vm.runInNewContext(scriptBody, sandbox);
    return {
      theme: attrs.get('data-theme'),
      colorScheme: sandbox.document.documentElement.style.colorScheme,
      metaColor: metaAttrs.get('content'),
      storedAfter: store.get('lockdin-theme') ?? null,
    };
  }

  assert.deepEqual(runScript(undefined, true), {
    theme: 'light',
    colorScheme: 'light',
    metaColor: '#F4F6F8',
    storedAfter: null,
  });
  assert.deepEqual(runScript(undefined, false), {
    theme: 'dark',
    colorScheme: 'dark',
    metaColor: '#151D25',
    storedAfter: null,
  });
  assert.deepEqual(runScript('system', true), {
    theme: 'light',
    colorScheme: 'light',
    metaColor: '#F4F6F8',
    storedAfter: null,
  });
  assert.deepEqual(runScript('dark', true), {
    theme: 'dark',
    colorScheme: 'dark',
    metaColor: '#151D25',
    storedAfter: 'dark',
  });
  assert.deepEqual(runScript('light', false), {
    theme: 'light',
    colorScheme: 'light',
    metaColor: '#F4F6F8',
    storedAfter: 'light',
  });

  // ThemeToggle renders only Light and Dark controls (System removed)
  assert.equal(src.includes("label: 'System'"), false);
  assert.ok(src.includes("label: 'Light'"));
  assert.ok(src.includes("label: 'Dark'"));
});
