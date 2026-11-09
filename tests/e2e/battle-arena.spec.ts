import { test, expect } from '@playwright/test';

test.describe('LOCKD.IN — Production Verification Suite', () => {
  // Stage 1: Boot & Scaffolding
  test('Stage 1: Boot & Scaffolding — Server returns 200 OK with valid metadata', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    const response = await page.goto('/');
    expect(response?.status()).toBe(200);

    // Title and responsive viewport
    await expect(page).toHaveTitle(/LOCKD\.IN/);
    const viewportMeta = page.locator('meta[name="viewport"]');
    await expect(viewportMeta).toHaveCount(1);

    // Assert zero critical unhandled errors
    expect(consoleErrors.filter((e) => !e.includes('favicon'))).toHaveLength(0);
  });

  // Stage 2: Layout & Asset Integrity
  test('Stage 2: Layout & Asset Integrity — Primary landmarks and bento grids visible', async ({ page }) => {
    await page.goto('/');

    // Check main brand logo & hero section
    await expect(page.getByText('LOCKD.IN', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Your semester');

    // Check CTA buttons
    const ctaButton = page.getByRole('link', { name: 'Launch Dashboard' });
    await expect(ctaButton).toBeVisible();

    const battleCTA = page.getByRole('link', { name: 'Try 1v1 Battle Arena' });
    await expect(battleCTA).toBeVisible();
  });

  // Stage 3: Student Dashboard & Subject Navigation
  test('Stage 3: Student Dashboard & Subject Navigation', async ({ page }) => {
    await page.goto('/dashboard');

    // Dashboard header
    await expect(page.getByRole('heading', { name: /time to lock in/i })).toBeVisible();

    // Check exam countdown
    await expect(page.getByText('Days Left')).toBeVisible();

    // Navigate to Subjects
    await page.getByRole('link', { name: 'Subjects', exact: true }).first().click();
    await expect(page).toHaveURL(/.*subjects/);
    await expect(page.getByRole('heading', { name: 'Subject Command Center' })).toBeVisible();

    // Navigate into Financial Accounting subject hub
    await page.getByRole('link', { name: 'Open Subject Hub' }).first().click();
    await expect(page).toHaveURL(/.*subjects\/accounting/);
    await expect(page.getByRole('heading', { name: 'Financial Accounting' })).toBeVisible();

    // Verify syllabus topics
    await expect(page.getByText('Journal Entries')).toBeVisible();
  });

  // Stage 4: Signature 1v1 Battle Arena Flow
  test('Stage 4: Battle Arena 1v1 Flow — Accounting Journal Entries', async ({ page }) => {
    // 1. Open Arena Create
    await page.goto('/arena/create');
    await expect(page.getByRole('heading', { name: 'Create Private Battle Room' })).toBeVisible();

    // 2. Click Create Private Room
    await page.getByRole('button', { name: 'Create Private Room' }).click();

    // 3. Verify Room Code is generated
    await expect(page.getByText('Private Room Code')).toBeVisible();

    // 4. Enter Match Lobby
    await page.getByRole('button', { name: 'Enter Match Lobby' }).click();
    await expect(page.getByRole('heading', { name: '1v1 Head-to-Head Challenge' })).toBeVisible();

    // 5. Confirm Ready Status
    const readyBtn = page.getByRole('button', { name: /I'm Ready/i });
    await expect(readyBtn).toBeVisible();
    await readyBtn.click();

    // 6. Verify countdown begins
    await expect(page.getByText(/LOCK IN/i).or(page.getByText(/Synchronizing Clocks/i))).toBeVisible({
      timeout: 6000,
    });

    // 7. Verify question presentation
    await expect(page.getByText(/Goods purchased for cash/i)).toBeVisible({ timeout: 10000 });

    // 8. Select an answer choice
    const correctChoice = page.getByText(/Debit Purchases A\/c Rs 50,000; Credit Cash A\/c Rs 50,000/i);
    await expect(correctChoice).toBeVisible();
    await correctChoice.click();

    // 9. Verify answer submission
    await expect(page.getByText(/Answer Submitted/i)).toBeVisible();
  });

  // Stage 5: Admin Control Center Navigation
  test('Stage 5: Admin Control Center Access & Question Bank Review', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Admin Control Center' })).toBeVisible();

    // Check Question Bank management
    await page.goto('/admin/questions');
    await expect(page.getByRole('heading', { name: 'AI Question Generator & Bank' })).toBeVisible();
    await expect(page.getByText('Question Bank (10 Items)')).toBeVisible();

    // Check Audit logs
    await page.goto('/admin/audit-logs');
    await expect(page.getByRole('heading', { name: 'Admin Audit Logs' })).toBeVisible();
    await expect(page.getByText('BOOTSTRAP_INITIAL_ADMIN')).toBeVisible();
  });
});

