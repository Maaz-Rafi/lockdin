import assert from 'node:assert/strict';
import { expect as baseExpect } from '@playwright/test';
const expect = baseExpect.configure({ timeout: 30000 });
// Real processing and access are covered separately by tests/learning/live.mjs.
export async function runWorkspaceBrowser({ browser, context, origin }) {
  const page = await context.newPage();
  page.setDefaultNavigationTimeout(90000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // This suite exercises workspace layout, not database availability. Supply two synthetic
  // published resources so the source-selection and selected-count controls have real inputs.
  await context.route(origin + '/api/student/learning*', route => route.fulfill({ json: {
    subjects: [{ id: 'synthetic-study-subject', name: 'Study Fixture', code: 'STUDY-TEST', slug: 'study-test',
      semester: 1, description: '', status: 'published', sort_order: 0 }],
    chapters: [{ id: 'synthetic-study-chapter', subject_id: 'synthetic-study-subject', name: 'Fixture Chapter',
      unit_number: 1, description: '', status: 'published', sort_order: 0 }],
    topics: [],
    resources: ['one', 'two'].map((suffix, index) => ({ id: 'synthetic-study-resource-' + suffix,
      subject_id: 'synthetic-study-subject', unit_id: 'synthetic-study-chapter', title: 'Fixture Source ' + (index + 1),
      description: 'Synthetic layout-test source', category: 'professor', file_kind: 'pdf', reference_url: null,
      source_attribution: 'Synthetic test fixture', distribution_approved: true, distribution_permission: 'Test only',
      preview_enabled: false, requires_subscription: false, is_ai_enabled: true, status: 'published',
      active_version_id: 'synthetic-study-version-' + suffix, pending_version_id: null, accessible: true, downloadable: false })),
    syllabi: [], syllabusItems: [], progress: [], chapterProgress: [], paid: true, entitlement: null,
  } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin + '/study-companion');
  const panel = (name) => page.locator(`[data-panel="${name}"]`);
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(2);
  const width = (await panel('chat').boundingBox()).width;
  await page
    .getByRole('button', { name: 'Collapse navigation', exact: true })
    .click();
  await expect
    .poll(async () => (await panel('chat').boundingBox()).width)
    .toBeGreaterThan(width);
  await page.getByRole('button', { name: 'Collapse Course Sources' }).click();
  await expect(panel('sources')).toHaveAttribute('data-collapsed', 'true');
  await expect(panel('studio')).toHaveAttribute('data-collapsed', 'false');
  await page.getByRole('button', { name: 'Enter focus mode' }).click();
  await expect(panel('studio')).toHaveAttribute('data-collapsed', 'true');
  await page.getByRole('button', { name: 'Exit focus mode' }).click();
  await expect(panel('sources')).toHaveAttribute('data-collapsed', 'true');
  await expect(panel('studio')).toHaveAttribute('data-collapsed', 'false');
  await page.getByRole('button', { name: 'Expand Course Sources' }).click();
  for (const name of ['Sources', 'Studio']) {
    const handle = page.getByRole('separator', {
      name: `Resize ${name} panel`,
    });
    await handle.focus();
    await handle.press(name === 'Sources' ? 'ArrowRight' : 'ArrowLeft');
    await expect(handle).toHaveAttribute('aria-valuenow', '24');
    const bounds = await handle.boundingBox();
    await page.mouse.move(bounds.x + 4, bounds.y + 120);
    await page.mouse.down();
    await page.mouse.move(
      bounds.x + (name === 'Sources' ? 50 : -50),
      bounds.y + 120,
      { steps: 8 },
    );
    await page.mouse.up();
    await handle.dblclick();
    await expect(handle).toHaveAttribute('aria-valuenow', '22');
  }
  await page.getByRole('checkbox').first().click();
  await page.getByRole('button', { name: 'Collapse Course Sources' }).click();
  await page.getByRole('button', { name: 'Expand Course Sources' }).click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(1);
  for (const [width, height] of [
    [1920, 1080],
    [1280, 800],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height });
    const tabs = page.getByRole('tablist', { name: 'Study workspace panels' });
    if (await tabs.isVisible()) {
      for (const name of ['Sources', 'Studio', 'Chat']) {
        await page.getByRole('tab', { name: new RegExp(name) }).click();
        await expect(panel(name.toLowerCase())).toBeVisible();
      }
      await expect(
        page.getByRole('textbox', { name: 'Ask about your sources' }),
      ).toBeVisible();
    }
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Collapse Course Sources' }).click();
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Expand Course Sources' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Expand navigation', exact: true }),
  ).toBeVisible();
  await page.evaluate(() =>
    localStorage.setItem('lockdin.study-layout.v1', '{broken'),
  );
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Collapse Course Sources' }),
  ).toBeVisible();
  const blocked = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await blocked.addCookies(await context.cookies());
  await blocked.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
  });
  const other = await blocked.newPage();
  other.setDefaultNavigationTimeout(90000);
  await other.goto(origin + '/study-companion');
  await other.getByRole('button', { name: 'Collapse Course Sources' }).click();
  await expect(
    other.getByRole('button', { name: 'Expand Course Sources' }),
  ).toBeVisible();
  await blocked.close();
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    'PASS: paid workspace fixture preserves sidebar, independent panels, focus, pointer/keyboard resizing, source selection, six responsive sizes, and blocked/malformed storage.',
  );
}
