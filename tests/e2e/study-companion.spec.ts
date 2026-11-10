import { test, expect } from '@playwright/test';

test.describe('AI Study Companion — NotebookLM-Inspired Workspace', () => {

  // Test 1: Landing Page Showcase Card
  test('Landing page features AI Study Companion card with direct link', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('AI Study Companion').first()).toBeVisible();
    await expect(page.getByText(/NotebookLM-inspired workspace grounded in your TAPMI course PDFs/i)).toBeVisible();

    const launchLink = page.getByRole('link', { name: /Launch Companion/i });
    await expect(launchLink).toBeVisible();
    await expect(launchLink).toHaveAttribute('href', '/study-companion');
  });

  // Test 2: Student Protection & Session Enforcement
  test('Study Companion route requires an approved Google login', async ({ page }) => {
    await page.goto('/study-companion');
    await expect(page).toHaveURL(/\/login\?error=session$/);
  });

  // Test 3: Legacy /prompts Route Redirect
  test('Legacy /prompts route redirects to /study-companion under session policy', async ({ page }) => {
    await page.goto('/prompts');
    await expect(page).toHaveURL(/\/login\?error=session$/);
  });

  // Test 4: Admin Knowledge Base Route Protection
  test('Admin Study Companion index requires admin authentication', async ({ page }) => {
    await page.goto('/admin/study-companion');
    await expect(page).toHaveURL(/\/admin-login$/);
  });

  test('Chat requires authentication before validating or retrieving sources', async ({request}) => {
    for(const data of [{},{question:'Explain accounting',selectedResourceIds:['res-1']}]) {
      const response=await request.post('/api/study-companion/chat',{data});
      expect(response.status()).toBe(401);
    }
  });
  test('Studio cannot generate artifacts anonymously',async({request})=>{
    const response=await request.post('/api/study-companion/studio',{data:{toolType:'flashcards',selectedResourceIds:['res-1']}});
    expect(response.status()).toBe(401);
  });

  // Test 7: Admin Resources Indexing API Security
  test('Admin resource indexing endpoint rejects anonymous requests', async ({ request }) => {
    const res = await request.post('/api/admin/resources/index', {
      data: {
        resourceId: 'res-1',
        action: 'reindex',
      },
    });

    expect(res.status()).toBe(401);
  });

});
