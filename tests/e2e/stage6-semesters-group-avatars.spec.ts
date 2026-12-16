import { test, expect } from '@playwright/test';
import path from 'node:path';

const ARTIFACT_DIR =
  'C:\\Users\\MAAZ RAFI\\.gemini\\antigravity\\brain\\8a4385dc-37c1-437d-9d46-823cad27fb8e';

test.describe('LOCKD.IN — Stage 6 Regression, Security & Viewport Verification', () => {
  test('new Stage 1-5 endpoints fail closed without authentication', async ({ request }) => {
    for (const getUrl of [
      '/api/student/semester',
      '/api/student/avatar?user=00000000-0000-0000-0000-000000000001',
      '/api/student/group-battles',
      '/api/guide/assistant?path=/dashboard',
      '/api/student/ai-usage',
    ]) {
      const res = await request.get(getUrl);
      expect([401, 403], `GET ${getUrl} must fail closed`).toContain(res.status());
    }

    for (const postUrl of [
      '/api/student/avatar',
      '/api/student/group-battles',
      '/api/guide/assistant',
    ]) {
      const res = await request.post(postUrl, { data: {} });
      expect([400, 401, 403], `POST ${postUrl} must fail closed`).toContain(res.status());
    }
  });

  test('new student & admin UI routes redirect unauthenticated requests cleanly to login', async ({ page }) => {
    for (const route of ['/dashboard', '/arena/group', '/leaderboard', '/quiz', '/profile', '/settings']) {
      await page.goto(route);
      expect(page.url()).toMatch(/\/login/);
    }
    await page.goto('/admin/semesters');
    expect(page.url()).toMatch(/\/admin-login/);
  });

  test('public application passes 360px, 768px & 1280px Light/Dark checks with real screenshots', async ({
    browser,
  }) => {
    test.setTimeout(90000);
    const ctx = await browser.newContext({ colorScheme: 'light' });
    const page = await ctx.newPage();
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Local Playwright test server lacks live Supabase credentials for public exam banner fetch
        if (!text.includes('status of 503') && !text.includes('ERR_NAME_NOT_RESOLVED')) {
          consoleErrors.push(text);
        }
      }
    });

    // Desktop 1280x800 Light
    await page.setViewportSize({ width: 1280, height: 800 });
    const res = await page.goto('/', { waitUntil: 'load' });
    expect(res?.status()).toBe(200);
    await expect(page).toHaveTitle(/LOCKD\.IN/i);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    const hasViewport = await page.evaluate(() => Boolean(document.querySelector('meta[name="viewport"]')));
    expect(hasViewport).toBe(true);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'stage6-app-desktop-1280-light.png'), fullPage: false });

    // Switch to Dark Mode via Light/Dark toggle & capture 1280x800 Dark
    await page.getByRole('button', { name: 'Dark theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'stage6-app-desktop-1280-dark.png'), fullPage: false });

    // Tablet 768x1024
    await page.setViewportSize({ width: 768, height: 1024 });
    const tabletOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(tabletOverflow).toBe(false);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'stage6-app-tablet-768-dark.png'), fullPage: false });

    // Mobile 360x780
    await page.setViewportSize({ width: 360, height: 780 });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(mobileOverflow).toBe(false);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'stage6-app-mobile-360-dark.png'), fullPage: false });

    // Mobile 360x780 Light on /login
    await page.getByRole('button', { name: 'Light theme' }).click();
    await page.goto('/login', { waitUntil: 'load' });
    const loginOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(loginOverflow).toBe(false);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'stage6-app-login-360-light.png'), fullPage: false });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    await ctx.close();
  });
});
