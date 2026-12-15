import { expect, test } from '@playwright/test';

test.describe('Guide Mode Phase 2 — Premium Depth & Handoff Verification', () => {
  test('Quiz Arena prefill parameters hydrate cleanly without console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/quiz?subject=accounting&difficulty=hard&count=10', {
      waitUntil: 'domcontentloaded',
    });

    const url = page.url();
    if (url.includes('/quiz')) {
      const hardBtn = page.getByRole('button', { name: /hard/i });
      if (await hardBtn.count()) {
        await expect(hardBtn.first()).toHaveAttribute('aria-pressed', 'true');
      }
      const countBtn = page.getByRole('button', { name: /10 Questions/i });
      if (await countBtn.count()) {
        await expect(countBtn.first()).toHaveAttribute('aria-pressed', 'true');
      }
    }

    expect(errors).toEqual([]);
  });

  test('Phase 2 API endpoints enforce authentication fail-closed', async ({ request }) => {
    const explainRes = await request.get('/api/guide/resources/test-res/explain?page=1&mode=eli5');
    expect([401, 403]).toContain(explainRes.status());

    const notesRes = await request.get('/api/guide/topics/test-topic/concept-notes');
    expect([401, 403]).toContain(notesRes.status());

    const adminContentRes = await request.get('/api/admin/guide/content');
    expect([401, 403]).toContain(adminContentRes.status());
  });
});
