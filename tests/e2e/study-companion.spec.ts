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

  // Test 5: AI Study Companion RAG Chat API Endpoint
  test('RAG Chat API returns grounded response with citations for course query', async ({ request }) => {
    // 1. Missing query validation
    const badReq = await request.post('/api/study-companion/chat', {
      data: {},
    });
    expect(badReq.status()).toBe(400);

    // 2. Valid question grounded in Financial Accounting
    const res = await request.post('/api/study-companion/chat', {
      data: {
        question: 'What are the 3 Golden Rules of Accounting in Unit 1?',
        selectedResourceIds: ['res-1'],
      },
    });

    expect(res.status()).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.answer).toBeTruthy();
    expect(data.citations.length).toBeGreaterThan(0);
    expect(data.citations[0].documentTitle).toContain('Unit 1: Dual Aspect Mechanics');
    expect(data.isGrounded).toBe(true);
  });

  // Test 6: AI Study Companion Studio API Endpoint
  test('Study Studio API generates interactive Flashcards and Quick Revision artifacts', async ({ request }) => {
    // 1. Flashcards tool
    const flashcardRes = await request.post('/api/study-companion/studio', {
      data: {
        toolType: 'flashcards',
        selectedResourceIds: ['res-1'],
        topic: 'Accounting Rules',
      },
    });

    expect(flashcardRes.status()).toBe(200);
    const flashcardData = await flashcardRes.json();
    expect(flashcardData.success).toBe(true);
    expect(flashcardData.artifact.tool_type).toBe('flashcards');
    expect(flashcardData.artifact.content.flashcards.length).toBeGreaterThan(0);

    // 2. Quick Revision tool
    const revisionRes = await request.post('/api/study-companion/studio', {
      data: {
        toolType: 'revision',
        selectedResourceIds: ['res-1'],
      },
    });

    expect(revisionRes.status()).toBe(200);
    const revisionData = await revisionRes.json();
    expect(revisionData.success).toBe(true);
    expect(revisionData.artifact.tool_type).toBe('revision');
    expect(revisionData.artifact.content.revision_summary.definitions.length).toBeGreaterThan(0);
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
