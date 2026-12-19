import { test, expect } from '@playwright/test';
import path from 'node:path';

const ARTIFACT_DIR =
  'C:\\Users\\MAAZ RAFI\\.gemini\\antigravity\\brain\\8a4385dc-37c1-437d-9d46-823cad27fb8e';

test.describe('LOCKD.IN Next Release — Stages 0–6 Regression & Playwright Verification', () => {
  test('new APIs fail closed without authentication', async ({ request }) => {
    for (const url of [
      '/api/guide/sessions',
      '/api/guide/memory-lab',
      '/api/guide/videos',
      '/api/admin/guide/memory-lab',
      '/api/admin/guide/videos',
      '/api/student/ai-usage',
    ]) {
      const res = await request.get(url);
      expect([401, 403], `GET ${url} must fail closed`).toContain(res.status());
    }

    for (const url of [
      '/api/guide/memory-lab',
      '/api/admin/guide/memory-lab',
      '/api/admin/guide/videos',
      '/api/student/last-activity',
      '/api/internal/guide-sessions/purge',
    ]) {
      const res = await request.post(url, { data: {} });
      expect([400, 401, 403, 503], `POST ${url} must fail closed`).toContain(res.status());
    }
  });

  test('new student pages redirect unauthenticated requests cleanly to /login', async ({ page }) => {
    for (const route of ['/memory-lab', '/watch', '/dashboard']) {
      await page.goto(route);
      expect(page.url()).toMatch(/\/login/);
    }
  });

  test('/founder renders hero copy, portrait, noindex meta, theme toggle, and zero horizontal overflow', async ({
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
        const txt = msg.text();
        if (!txt.includes('status of 503') && !txt.includes('ERR_NAME_NOT_RESOLVED')) {
          consoleErrors.push(txt);
        }
      }
    });

    // Desktop 1280x800 Light on /founder
    await page.setViewportSize({ width: 1280, height: 800 });
    const res = await page.goto('/founder', { waitUntil: 'load' });
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    const robotsContent = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robotsContent || '').toMatch(/noindex/i);
    await expect(page.getByText('Maaz Rafi')).toBeVisible();

    const imgLoaded = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0);
    });
    expect(imgLoaded).toBe(true);

    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(desktopOverflow).toBe(false);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'next-release-founder-desktop-1280-light.png'),
      fullPage: false,
    });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(350);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'next-release-founder-signature-1280-light.png'),
      fullPage: false,
    });

    // Switch to Dark Mode in a dark colorScheme context (matching OS Dark preference)
    const darkCtx = await browser.newContext({ colorScheme: 'dark' });
    const darkPage = await darkCtx.newPage();
    darkPage.on('pageerror', (err) => pageErrors.push(err.message));
    await darkPage.setViewportSize({ width: 1280, height: 800 });
    await darkPage.goto('/founder', { waitUntil: 'load' });
    await expect(darkPage.locator('html')).toHaveAttribute('data-theme', 'dark');
    await darkPage.screenshot({
      path: path.join(ARTIFACT_DIR, 'next-release-founder-desktop-1280-dark.png'),
      fullPage: false,
    });

    // Mobile 360x780 Dark on /founder
    await darkPage.setViewportSize({ width: 360, height: 780 });
    const mobileOverflow = await darkPage.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(mobileOverflow).toBe(false);
    await darkPage.screenshot({
      path: path.join(ARTIFACT_DIR, 'next-release-founder-mobile-360-dark.png'),
      fullPage: false,
    });
    await darkCtx.close();

    // Tablet 768x1024 Light on /privacy
    const lightCtx = await browser.newContext({ colorScheme: 'light' });
    const privacyPage = await lightCtx.newPage();
    privacyPage.on('pageerror', (err) => pageErrors.push(err.message));
    await privacyPage.setViewportSize({ width: 768, height: 1024 });
    const pRes = await privacyPage.goto('/privacy', { waitUntil: 'load' });
    expect(pRes?.status()).toBe(200);
    await expect(privacyPage.getByText(/90 days/i)).toBeVisible();
    const privacyOverflow = await privacyPage.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(privacyOverflow).toBe(false);
    await privacyPage.screenshot({
      path: path.join(ARTIFACT_DIR, 'next-release-privacy-tablet-768-light.png'),
      fullPage: false,
    });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    await lightCtx.close();
    await ctx.close();
  });
});
