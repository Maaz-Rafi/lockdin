import { test, expect } from '@playwright/test';

const PUBLIC_PATHS = ['/', '/privacy', '/login', '/admin-login'] as const;

test.describe('Blue/Amber brand theme & responsive integrity', () => {
  test('public routes load cleanly without console/page errors, broken images, or overflow', async ({ page }) => {
    test.setTimeout(90000);
    const errors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Ignore isolated fixture network/auth calls if offline
        if (!text.includes('ERR_NAME_NOT_RESOLVED')) {
          consoleErrors.push(text);
        }
      }
    });

    const viewports = [
      { width: 375, height: 667 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const path of PUBLIC_PATHS) {
        const res = await page.goto(path, { waitUntil: 'load', timeout: 45000 });
        expect(res?.status()).toBe(200);
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);

        const metrics = await page.evaluate(async () => {
          const imgs = Array.from(document.querySelectorAll('img'));
          await Promise.all(
            imgs.map((img) =>
              img.complete
                ? Promise.resolve()
                : new Promise((resolve) => {
                    img.addEventListener('load', resolve, { once: true });
                    img.addEventListener('error', resolve, { once: true });
                  }),
            ),
          );
          const brokenImgs = imgs
            .filter((img) => !img.complete || img.naturalWidth === 0)
            .map((img) => img.getAttribute('src') || img.alt || 'unknown');
          return {
            overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
            brokenImgs,
            hasViewportMeta: Boolean(document.querySelector('meta[name="viewport"]')),
          };
        });
        expect(metrics.hasViewportMeta).toBe(true);
        expect(metrics.brokenImgs, `${path} broken images at ${vp.width}x${vp.height}`).toEqual([]);
        expect(metrics.overflow, `${path} overflow at ${vp.width}x${vp.height}`).toBe(false);
      }
    }

    expect(errors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('follows OS color scheme on first visit, hides System button, persists manual selection, and migrates legacy system value', async ({
    browser,
  }) => {
    test.setTimeout(60000);
    const darkCtx = await browser.newContext({ colorScheme: 'dark' });
    const darkPage = await darkCtx.newPage();
    await darkPage.goto('/');
    await expect(darkPage.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Only Light and Dark options exist in Theme mode toggle; System button does not exist
    const themeGroup = darkPage.getByRole('group', { name: 'Theme mode' });
    await expect(themeGroup).toBeVisible();
    await expect(darkPage.getByRole('button', { name: 'Light theme' })).toBeVisible();
    await expect(darkPage.getByRole('button', { name: 'Dark theme' })).toHaveAttribute('aria-pressed', 'true');
    await expect(darkPage.getByRole('button', { name: /system/i })).toHaveCount(0);

    // Check brand dark bg token resolves to #151D25 -> rgb(21, 29, 37)
    const darkBg = await darkPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(darkBg).toBe('rgb(21, 29, 37)');

    // Manual override to Light persists across reload even in dark OS context
    await darkPage.getByRole('button', { name: 'Light theme' }).click();
    await expect(darkPage.locator('html')).toHaveAttribute('data-theme', 'light');
    await darkPage.reload();
    await expect(darkPage.locator('html')).toHaveAttribute('data-theme', 'light');
    const lightBg = await darkPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(lightBg).toBe('rgb(244, 246, 248)');

    // Legacy 'system' value clears cleanly and falls back to OS preference ('dark')
    await darkPage.evaluate(() => localStorage.setItem('lockdin-theme', 'system'));
    await darkPage.reload();
    await expect(darkPage.locator('html')).toHaveAttribute('data-theme', 'dark');
    const storedAfterMigration = await darkPage.evaluate(() => localStorage.getItem('lockdin-theme'));
    expect(storedAfterMigration).toBeNull();
    await darkCtx.close();

    // First visit in light OS context defaults cleanly to light
    const lightCtx = await browser.newContext({ colorScheme: 'light' });
    const lightPage = await lightCtx.newPage();
    await lightPage.goto('/');
    await expect(lightPage.locator('html')).toHaveAttribute('data-theme', 'light');
    await lightCtx.close();
  });

  test('landing headline keeps "Your study zone." in blue and privacy page includes watermark and activity disclosures', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    const blueSpan = page.getByText('Your study zone.', { exact: true });
    await expect(blueSpan).toBeVisible();
    const color = await blueSpan.evaluate((el) => getComputedStyle(el).color);
    expect(color).toBe('rgb(102, 137, 166)'); // #6689A6 decorative blue

    await page.goto('/privacy');
    await expect(page.getByText(/Personalized document watermarks/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: /Administrator Activity Tracking/i })).toBeVisible();
    await expect(page.getByText(/180-day operational retention period/i)).toBeVisible();
  });
});
