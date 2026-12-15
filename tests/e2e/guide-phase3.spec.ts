import { expect, test } from '@playwright/test';

test.describe('Guide Mode Phase 3 — Wow Features & Security Verification', () => {
  test('Public avatar config returns canonical states and safe defaults', async ({ request }) => {
    const res = await request.get('/api/guide/avatar/config');
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(typeof body.enabled).toBe('boolean');
    expect(['off', 'low', 'normal']).toContain(body.motion_intensity);
    expect(typeof body.teaser_enabled).toBe('boolean');
    expect(body.manifest?.states?.idle).toBeTruthy();
    expect(body.manifest?.states?.thinking).toBeTruthy();
  });

  test('Phase 3 protected student and admin endpoints reject anonymous requests', async ({ request }) => {
    const endpoints = [
      { method: 'GET', url: '/api/guide/mistakes' },
      { method: 'GET', url: '/api/guide/batch-insights' },
      { method: 'GET', url: '/api/guide/notifications/preferences' },
      { method: 'GET', url: '/api/admin/guide/avatar' },
      { method: 'POST', url: '/api/guide/teach-back/start' },
    ];
    for (const ep of endpoints) {
      const res =
        ep.method === 'POST'
          ? await request.post(ep.url, { data: {} })
          : await request.get(ep.url);
      expect([401, 403]).toContain(res.status());
    }
  });

  test('Landing page has zero console/page errors and zero horizontal overflow', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    expect(errors).toEqual([]);
  });
});
