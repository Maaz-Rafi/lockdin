import { test, expect } from '@playwright/test';

test('student study and battle pages require an approved Google login', async ({ page }) => {
  test.setTimeout(120000); // Cold Next.js compilation can take longer for the first protected page.
  page.setDefaultNavigationTimeout(120000);
  for (const path of ['/dashboard', '/subjects/accounting', '/vault', '/study-companion', '/quiz', '/arena', '/arena/create', '/profile', '/settings']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login\?error=session$/);
  }
});

test('admin pages and APIs reject anonymous requests', async ({ page, request }) => {
  test.setTimeout(120000); // Cold Next.js compilation can take longer across multiple admin routes.
  page.setDefaultNavigationTimeout(120000);
  for (const path of ['/admin', '/admin/users', '/admin/questions', '/admin/audit-logs', '/admin/study-companion']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/admin-login$/);
  }
  expect((await request.get('/api/admin/users')).status()).toBe(401);
  expect((await request.post('/api/admin/questions/generate', { data: {} })).status()).toBe(401);
  expect((await request.get('/api/student/session')).status()).toBe(401);
});
