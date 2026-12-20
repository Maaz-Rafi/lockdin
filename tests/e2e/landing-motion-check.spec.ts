import { expect, test } from '@playwright/test';

const ARTIFACT_DIR = 'C:/Users/MAAZ RAFI/.gemini/antigravity/brain/8a4385dc-37c1-437d-9d46-823cad27fb8e';

test('landing page motion, scroll reveals, reduced motion & responsive layout', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  const res = await page.goto('/', { waitUntil: 'networkidle' });
  expect(res?.status()).toBe(200);

  await expect(page).toHaveTitle(/LOCKD\.IN/i);
  await expect(page.locator('header')).toBeVisible();
  await expect(page.locator('main')).toBeVisible();
  await expect(page.locator('footer')).toBeVisible();
  expect(await page.locator('h1').count()).toBe(1);

  // Wait for hero entrance choreography to settle
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${ARTIFACT_DIR}/landing-motion-desktop-1280-light.png` });

  // Scroll down so ScrollReveal triggers on the alternating feature rows
  await page.evaluate(async () => {
    const step = 450;
    for (let y = 0; y <= document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 140));
    }
  });
  await page.waitForTimeout(600);
  const revealedCount = await page.locator(".lp-reveal[data-revealed='true']").count();
  expect(revealedCount).toBeGreaterThanOrEqual(4);

  await page.evaluate(() => window.scrollTo(0, 720));
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${ARTIFACT_DIR}/landing-motion-features-1280-light.png` });

  // Dark theme check
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${ARTIFACT_DIR}/landing-motion-desktop-1280-dark.png` });

  // Responsive overflow checks across 375x667, 768x1024, 1280x800
  for (const vp of [
    { width: 375, height: 667, snap: 'landing-motion-mobile-375-dark.png' },
    { width: 768, height: 1024, snap: '' },
    { width: 1280, height: 800, snap: '' },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(200);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(1);
    if (vp.snap) {
      await page.screenshot({ path: `${ARTIFACT_DIR}/${vp.snap}` });
    }
  }

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('landing page respects prefers-reduced-motion: reduce', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const res = await page.goto('/', { waitUntil: 'networkidle' });
  expect(res?.status()).toBe(200);
  const firstOpacity = await page.locator('.lp-reveal').first().evaluate((el) => getComputedStyle(el).opacity);
  expect(firstOpacity).toBe('1');
  await expect(page.locator(".lp-reveal[data-revealed='true']").first()).toBeAttached({ timeout: 10000 });
  const revealed = await page.locator(".lp-reveal[data-revealed='true']").count();
  expect(revealed).toBeGreaterThanOrEqual(4);
  await context.close();
});
