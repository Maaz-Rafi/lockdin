import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { expect as baseExpect } from '@playwright/test';
const expect = baseExpect.configure({ timeout: 15000 });

// Runs against the isolated approved-student fixture, never a real account.
export async function runWorkspaceBrowser({ browser, context, origin }) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (/hydration|hydrated|didn't match/i.test(message.text())) errors.push(message.text()); });
  await mkdir('test-results/workspace', { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin + '/study-companion');
  const panel = name => page.locator(`[data-panel="${name}"]`);
  const box = async name => (await panel(name).boundingBox()).width;
  const composer = page.getByRole('textbox', { name: 'Ask about your sources' });
  const collapsed = async (name, value) => expect(panel(name)).toHaveAttribute('data-collapsed', String(value));
  const noOverflow = async () => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'No page horizontal overflow');
    assert.equal(await page.locator('main').evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, 'No hidden workspace overflow');
  };
  await expect(page.getByText('What are we learning today?')).toBeVisible();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(2);
  await noOverflow();
  // Confirm hydration before screenshots temporarily hide input carets.
  await page.getByRole('button', { name: 'Collapse navigation', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Expand navigation', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Expand navigation', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Collapse navigation', exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/workspace/desktop.png', fullPage: true });

  const initialChat = await box('chat');
  await page.getByRole('button', { name: 'Collapse navigation', exact: true }).click();
  await expect(page.getByTestId('main-sidebar')).toHaveAttribute('data-collapsed', 'true');
  await expect.poll(() => box('chat')).toBeGreaterThan(initialChat);
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'AI Study Companion', exact: true }).hover();
  await expect(page.locator('aside span[aria-hidden=true]').filter({ hasText: 'AI Study Companion' })).toBeVisible();
  await page.getByRole('button', { name: 'Collapse Course Sources' }).click();
  await collapsed('sources', true); await collapsed('studio', false);
  await expect.poll(() => box('sources')).toBe(52);
  await page.getByRole('button', { name: 'Collapse AI Study Studio' }).click();
  await collapsed('studio', true);
  await page.getByRole('button', { name: 'Expand Course Sources' }).click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Enter focus mode' }).click();
  await collapsed('sources', true); await collapsed('studio', true);
  await page.getByRole('button', { name: 'Exit focus mode' }).click();
  await collapsed('sources', false); await collapsed('studio', true);
  await page.getByRole('button', { name: 'Expand AI Study Studio' }).click();

  for (const name of ['Sources', 'Studio']) {
    const handle = page.getByRole('separator', { name: `Resize ${name} panel` });
    const oldWidth = await box(name.toLowerCase());
    const rect = await handle.boundingBox();
    await page.mouse.move(rect.x + rect.width / 2, rect.y + 120);
    await page.mouse.down();
    await page.mouse.move(rect.x + rect.width / 2 + (name === 'Studio' ? -70 : 70), rect.y + 120, { steps: 8 });
    await page.mouse.up();
    assert.ok(await box(name.toLowerCase()) > oldWidth + 30, `${name} pointer resize`);
    await handle.focus(); await handle.press('Home');
    await expect(handle).toHaveAttribute('aria-valuenow', '22');
    await handle.press(name === 'Studio' ? 'ArrowLeft' : 'ArrowRight');
    await expect(handle).toHaveAttribute('aria-valuenow', '24');
    await handle.dblclick(); await expect(handle).toHaveAttribute('aria-valuenow', '22');
  }
  await page.getByRole('button', { name: 'Collapse RAG Study Chat' }).click();
  await collapsed('chat', true); await collapsed('sources', false);
  await page.getByRole('button', { name: 'Expand RAG Study Chat' }).click();
  await page.getByRole('checkbox').first().click();
  await expect(page.getByText('1 source selected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Collapse Course Sources' }).click();
  await page.getByRole('button', { name: 'Expand Course Sources' }).click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(1);

  // Observe the real request contract while using deterministic visual data for long-form rendering.
  let chatBody;
  await page.route('**/api/study-companion/chat', async route => {
    chatBody = route.request().postDataJSON();
    await route.fulfill({ json: { success: true, answer: '## A clearer explanation\n\n' + 'Assets equal liabilities plus capital. '.repeat(120) + '\n\n| Concept | Meaning |\n|---|---|\n| Assets | Resources owned |\n\n$$A = L + C$$\n\n`' + 'LongIdentifier'.repeat(40) + '`', citations: [{ id: 'test-citation', resourceId: 'res-1', documentTitle: 'Unit 1: Dual Aspect Mechanics & Rules of Debit-Credit.pdf', pageNumber: 4 }] } });
  });
  await composer.fill('Explain the accounting equation');
  await composer.press('Enter');
  await expect(page.getByText('A clearer explanation', { exact: true })).toBeVisible();
  assert.deepEqual(chatBody.selectedResourceIds, ['res-2']);
  assert.equal(chatBody.question, 'Explain the accounting equation');
  await expect(page.locator('[data-chat-scroll] table')).toBeVisible();
  await expect(page.locator('[data-chat-scroll] .katex').first()).toBeVisible();
  await noOverflow();
  assert.ok((await composer.boundingBox()).y < 900, 'Composer remains in view after long response');
  await page.getByRole('button', { name: /\[1\]/ }).click();
  await expect(page.getByText('Exemplar Content Excerpt:', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close Preview' }).click();
  await page.getByRole('button', { name: 'Flashcards', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reveal Answer', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Reveal Answer', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show Question', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Expand artifact' }).click();
  await expect(page.getByRole('dialog', { name: 'Study artifact' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Enter focus mode' }).click();
  await expect(page.getByText('A clearer explanation', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/workspace/focus.png', fullPage: true });
  await page.getByRole('button', { name: 'Exit focus mode' }).click();
  await expect(page.getByRole('button', { name: 'Show Question', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Show all study tools' }).click();
  for (const tool of ['Study Notes', 'Quick Revision', 'Practice Questions', 'Explain Simply', 'Problem Solver']) {
    await page.getByRole('button', { name: tool, exact: true }).click();
    await expect(page.getByRole('button', { name: 'Expand artifact' })).toBeVisible();
    await page.getByRole('button', { name: 'Show all study tools' }).click();
  }
  await page.getByRole('button', { name: 'Collapse Course Sources' }).click();
  await page.reload();
  await collapsed('sources', true);
  await expect(page.getByRole('button', { name: 'Expand navigation', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Expand Course Sources' }).click();

  for (const [width, height] of [[1920,1080],[1280,800],[1024,768],[768,1024],[390,844],[320,640]]) {
    await page.setViewportSize({ width, height });
    await noOverflow();
    const tabs = page.getByRole('tablist', { name: 'Study workspace panels' });
    if (await tabs.isVisible()) {
      for (const name of ['Sources', 'Studio', 'Chat']) {
        await page.getByRole('tab', { name: new RegExp(name) }).click();
        await expect(panel(name.toLowerCase())).toBeVisible();
        await noOverflow();
      }
      await expect(composer).toBeVisible();
      const bounds = await composer.boundingBox();
      assert.ok(bounds.y + bounds.height <= height - 50, 'Mobile composer clears bottom navigation');
    }
    await page.screenshot({ path: `test-results/workspace/${width}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Student navigation' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Student navigation' })).toHaveCount(0);
  await page.getByRole('tab', { name: /Sources/ }).click();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await page.getByRole('tab', { name: 'Chat', exact: true }).click();
  await expect(composer).toBeDisabled();
  await page.getByRole('tab', { name: /Sources/ }).click();
  await page.getByRole('textbox', { name: 'Search course sources' }).fill('nothing matches');
  await expect(page.getByText('No sources match your search.')).toBeVisible();
  // Malformed and blocked local storage must not prevent hydration or navigation.
  await page.evaluate(() => localStorage.setItem('lockdin.study-layout.v1', '{broken'));
  await page.reload();
  await page.setViewportSize({ width: 1440, height: 900 });
  await collapsed('sources', false);
  const blocked = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await blocked.addCookies(await context.cookies());
  await blocked.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('blocked'); }; Storage.prototype.getItem = () => { throw new Error('blocked'); }; });
  const blockedPage = await blocked.newPage();
  await blockedPage.goto(origin + '/study-companion');
  await blockedPage.getByRole('button', { name: 'Collapse navigation', exact: true }).click();
  await blockedPage.getByRole('button', { name: 'Collapse Course Sources' }).click();
  await expect(blockedPage.getByRole('button', { name: 'Expand Course Sources' })).toBeVisible();
  await blocked.close();
  assert.deepEqual(errors, [], 'No client errors or hydration failures');
  await page.close();
  console.log('PASS: study workspace sidebar, independent panels, focus restoration, pointer/keyboard resizing, storage, source selection, chat/citations/math/tables, six Studio tools, artifact dialog, and six responsive sizes.');
}
