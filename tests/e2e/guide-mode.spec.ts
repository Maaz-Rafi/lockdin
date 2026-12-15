import { test, expect } from '@playwright/test';

test.describe('Guide Mode Phase 1 security, assets & regressions', () => {
  test('protected Guide student and admin routes reject anonymous requests cleanly', async ({ page, request }) => {
    test.setTimeout(120000);
    page.setDefaultNavigationTimeout(60000);

    await page.goto('/guide');
    await expect(page).toHaveURL(/\/login\?error=session$/);

    await page.goto('/admin/guide');
    await expect(page).toHaveURL(/\/admin-login$/);

    for (const apiPath of [
      '/api/guide/bootstrap',
      '/api/guide/roadmap',
      '/api/guide/mindmap',
      '/api/guide/missions',
      '/api/guide/entitlements',
      '/api/admin/guide/settings',
      '/api/admin/guide/persona',
      '/api/admin/guide/feature-gates',
      '/api/admin/guide/topic-graph',
      '/api/admin/guide/feedback',
      '/api/admin/guide/analytics',
    ]) {
      const res = await request.get(apiPath);
      expect([401, 403]).toContain(res.status());
    }

    const chatRes = await request.post('/api/guide/chat', { data: { message: 'hello' } });
    expect([401, 403]).toContain(chatRes.status());
  });

  test('Lockie manifest and canonical WebP assets load cleanly over HTTP', async ({ request }) => {
    const manifestRes = await request.get('/lockie/manifest.json');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.name).toBe('Lockie');
    expect(typeof manifest.states).toBe('object');

    const filesToCheck = new Set<string>(Object.values(manifest.states));
    if (manifest.extras?.logo) filesToCheck.add(manifest.extras.logo);
    for (const file of filesToCheck) {
      const imgRes = await request.get(`/lockie/${file}`);
      expect(imgRes.status(), `/lockie/${file} HTTP status`).toBe(200);
      const body = await imgRes.body();
      expect(body.length).toBeGreaterThan(1000);
    }
  });

  test('Classic routes keep zero overflow across 360px, 768px, and 1280px in Light and Dark themes', async ({ page }) => {
    test.setTimeout(90000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      for (const vp of [
        { width: 360, height: 720 },
        { width: 768, height: 1024 },
        { width: 1280, height: 800 },
      ]) {
        await page.setViewportSize(vp);
        for (const path of ['/', '/login', '/admin-login', '/privacy']) {
          const res = await page.goto(path, { waitUntil: 'load', timeout: 45000 });
          expect(res?.status()).toBe(200);
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
          );
          expect(overflow, `${path} overflow at ${vp.width} (${colorScheme})`).toBe(false);
        }
      }
    }
    expect(errors).toEqual([]);
  });
});
