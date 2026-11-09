import { test, expect } from '@playwright/test';

test.describe('Playwright Verification Protocol — 6 Lifecycle Stages', () => {

  // ==========================================
  // STAGE 1: Boot & Scaffolding
  // ==========================================
  test('Stage 1: Boot & Scaffolding Verification', async ({ page }) => {
    const consoleErrors: string[] = [];
    const unhandledExceptions: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      unhandledExceptions.push(err.message);
    });

    // 1. Verify 200 OK
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);

    // 2. Verify <title> and DOCTYPE
    await expect(page).toHaveTitle(/LOCKD\.IN/i);
    const hasDoctype = await page.evaluate(() => document.doctype?.name === 'html');
    expect(hasDoctype).toBe(true);

    // 3. Verify responsive <meta name="viewport">
    const viewportMeta = page.locator('meta[name="viewport"]');
    await expect(viewportMeta).toHaveCount(1);
    const content = await viewportMeta.getAttribute('content');
    expect(content).toContain('width=device-width');

    // 4. Zero console errors and zero unhandled page exceptions
    const filteredErrors = consoleErrors.filter((e) => !e.includes('favicon'));
    expect(filteredErrors).toHaveLength(0);
    expect(unhandledExceptions).toHaveLength(0);
  });

  // ==========================================
  // STAGE 2: Layout & Asset Integrity
  // ==========================================
  test('Stage 2: Layout & Asset Integrity Verification', async ({ page }) => {
    const failedImageUrls: string[] = [];

    page.on('response', (res) => {
      if (res.request().resourceType() === 'image' && res.status() >= 400) {
        failedImageUrls.push(res.url());
      }
    });

    await page.goto('/');

    // 1. Primary landmarks visible
    const main = page.locator('main').or(page.locator('[role="main"]')).first();
    await expect(main).toBeVisible();

    const header = page.locator('header').or(page.locator('nav')).first();
    await expect(header).toBeVisible();

    // 2. Images check: naturalWidth > 0 and zero 404 images
    const brokenImages = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      return imgs
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.src);
    });
    expect(brokenImages).toHaveLength(0);
    expect(failedImageUrls).toHaveLength(0);

    // 3. Visual Layout snapshot confirmation
    const heroHeading = page.getByRole('heading', { level: 1 });
    await expect(heroHeading).toBeVisible();
    await expect(heroHeading).toContainText('Your semester. Your study zone.');
  });

  // ==========================================
  // STAGE 3: Interactivity & State Management
  // ==========================================
  test('Stage 3: Interactivity & State Management — The Vault & Filters', async ({ page }) => {
    await page.goto('/vault');
    await expect(page.getByRole('heading', { name: 'The Notes Vault' })).toBeVisible();

    // Search filter
    const searchInput = page.getByPlaceholder(/Search by title/i);
    await expect(searchInput).toBeVisible();
    await searchInput.fill('Dual Aspect');

    // Filter responds
    await expect(page.getByText(/Dual Aspect Mechanics/i).first()).toBeVisible();

    // Clear search
    await searchInput.fill('');

    // Dropdown filter
    const typeSelect = page.locator('select').nth(1);
    await typeSelect.selectOption('formula_sheet');
    await expect(page.getByText(/Formula Cheat Sheet/i).first()).toBeVisible();
  });

  // ==========================================
  // STAGE 4: Responsive & Viewport Testing
  // ==========================================
  test('Stage 4: Responsive & Viewport Testing — No Horizontal Overflow', async ({ page }) => {
    const viewports = [
      { name: 'Mobile (iPhone SE)', width: 375, height: 667 },
      { name: 'Tablet (iPad)', width: 768, height: 1024 },
      { name: 'Desktop (Laptop)', width: 1280, height: 800 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/dashboard');

      // Check no horizontal scroll overflow: scrollWidth <= clientWidth
      const hasOverflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth;
      });
      expect(hasOverflow, `Overflow detected on ${vp.name}`).toBe(false);

      // On mobile & tablet, verify mobile navigation is present
      if (vp.width <= 768) {
        const bottomNav = page.locator('nav.safe-area-bottom');
        await expect(bottomNav).toBeVisible();

        // Test drawer opening
        const moreBtn = page.getByRole('button', { name: 'More' });
        await moreBtn.click();
        await expect(page.getByText('All Study Hubs')).toBeVisible();

        // Close drawer
        await page.locator('button:has(svg.lucide-x)').click();
      }
    }
  });

  // ==========================================
  // STAGE 5: Accessibility & Semantic Structure
  // ==========================================
  test('Stage 5: Accessibility & Semantic Structure', async ({ page }) => {
    await page.goto('/dashboard');

    // Single h1 per page
    const h1Elements = page.locator('h1');
    await expect(h1Elements).toHaveCount(1);

    // Interactive controls have accessible names
    const unlabeledButtons = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      return buttons.filter((b) => {
        const name = b.getAttribute('aria-label') || b.innerText.trim() || b.getAttribute('title');
        return !name;
      }).length;
    });
    expect(unlabeledButtons).toBe(0);
  });

  // ==========================================
  // STAGE 6: End-to-End User Journeys & Smoke Verification
  // ==========================================
  test('Stage 6: Complete Student Journey Smoke Verification', async ({ page }) => {
    // 1. Landing
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // 2. Demo Student Login
    await page.goto('/login');
    await page.getByRole('button', { name: 'Demo Student' }).click();
    await expect(page).toHaveURL(/.*dashboard/);

    // 3. Subject Center & Checklist
    await page.goto('/subjects/accounting');
    await expect(page.getByRole('heading', { name: 'Financial Accounting' })).toBeVisible();
    await expect(page.getByText('Journal Entries')).toBeVisible();

    // 4. Last-Night Rescue Kit
    await page.goto('/rescue-kit');
    await expect(page.getByRole('heading', { name: 'Last-Night Rescue Kit' })).toBeVisible();
    await expect(page.getByText('The 3 Golden Rules of Accounting')).toBeVisible();

    // 5. Doubt Drop
    await page.goto('/doubts');
    await expect(page.getByRole('heading', { name: 'Doubt Drop' })).toBeVisible();
    await expect(page.getByText(/Machinery installation wage capitalized/i)).toBeVisible();

    // 6. 1v1 Battle Arena Match Completion
    await page.goto('/arena/create');
    await page.getByRole('button', { name: 'Create Private Room' }).click();
    await page.getByRole('button', { name: 'Enter Match Lobby' }).click();
    await page.getByRole('button', { name: /I'm Ready/i }).click();

    // Question appears
    await expect(page.getByText(/Goods purchased for cash/i)).toBeVisible({ timeout: 10000 });
    const choice = page.getByText(/Debit Purchases A\/c Rs 50,000; Credit Cash A\/c Rs 50,000/i);
    await choice.click();
    await expect(page.getByText(/Answer Submitted/i)).toBeVisible();

    // 7. Admin Question Bank & Gemini Generator
    await page.goto('/admin/questions');
    await expect(page.getByRole('heading', { name: 'AI Question Generator & Bank' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Generate AI Questions' })).toBeVisible();
  });

});

