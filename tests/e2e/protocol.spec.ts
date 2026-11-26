import { test, expect } from '@playwright/test';

test('public landing page has valid metadata and no page exceptions', async ({ page }) => {
  const errors: string[] = [];
  const cspViolations: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => {
    if (msg.text().includes('Content Security Policy')) cspViolations.push(msg.text());
  });
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  expect(response?.headers()['content-security-policy-report-only']).toContain("frame-ancestors 'none'");
  await expect(page).toHaveTitle(/LOCKD\.IN/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
  expect(cspViolations).toEqual([]);
});

test('login pages show real login options without demo bypasses', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Student sign-in', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Demo Student' })).toHaveCount(0);
  await page.goto('/admin-login');
  await expect(page.getByLabel('Admin password', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Demo Admin' })).toHaveCount(0);
});

test('login pages fit mobile screens', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  for (const path of ['/login', '/admin-login']) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  }
});
