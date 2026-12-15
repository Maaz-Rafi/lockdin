import { test, expect } from '@playwright/test';

test.describe('LOCKD.IN Guide Mode Stages 1–6 Verification', () => {
  test('anonymous callers cannot bypass auth on Stage 2-6 Guide or Admin endpoints', async ({ request }) => {
    for (const apiGet of [
      '/api/guide/session/bootstrap',
      '/api/guide/last-points?subjectId=00000000-0000-0000-0000-000000000001',
      '/api/guide/last-night?subjectId=00000000-0000-0000-0000-000000000001',
      '/api/guide/share-card?subjectId=00000000-0000-0000-0000-000000000001',
      '/api/admin/guide/subjects/readiness',
      '/api/admin/guide/content/jobs',
      '/api/admin/guide/session-settings',
      '/api/admin/guide/sessions/quality',
    ]) {
      const res = await request.get(apiGet);
      expect([401, 403]).toContain(res.status());
    }

    for (const apiPost of [
      '/api/guide/session/start',
      '/api/guide/sample-paper/create',
      '/api/admin/guide/content/jobs',
    ]) {
      const res = await request.post(apiPost, { data: {} });
      expect([401, 403]).toContain(res.status());
    }
  });

  test('new canonical brand logo assets return 200 OK', async ({ request }) => {
    const logoPng = await request.get('/lockdin-logo.png');
    expect(logoPng.status()).toBe(200);
    const logoWebp = await request.get('/lockdin-logo.webp');
    expect(logoWebp.status()).toBe(200);
  });

  test('landing & privacy render with zero console errors, brand disclosures, and no horizontal overflow', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: 1280, height: 800 });
    const homeRes = await page.goto('/');
    expect(homeRes?.status()).toBe(200);
    await expect(page.locator('header, main').first()).toBeVisible();
    const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(desktopOverflow).toBe(false);

    const privacyRes = await page.goto('/privacy');
    expect(privacyRes?.status()).toBe(200);
    await expect(page.getByText(/90 days/i)).toBeVisible();
    await expect(page.getByText(/brand-only/i)).toBeVisible();

    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(mobileOverflow).toBe(false);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
