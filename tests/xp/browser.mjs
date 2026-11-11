// Run against the development server with: npm run test:xp:browser
// Uses a temporary Edge profile so the user's browser XP is never changed.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, basename } from 'node:path';
import { chromium, expect } from '@playwright/test';

export async function runXpBrowser({ origin, studentId, startingBalance = 0, cookies = [] }) {
const profileDir = await mkdtemp(join(tmpdir(), 'lockdin-xp-'));
const prefix = `lockdin:practice-xp:v1:${studentId}:`;
const errors = [];
let context;
async function launch() {
  const result = await chromium.launchPersistentContext(profileDir, { channel: 'msedge', headless: true });
  await result.route(origin + '/api/student/quiz-arena', async route => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json:{ paid:true, freeUsed:false, saved:null } });
      return;
    }
    const selection = route.request().postDataJSON();
    await route.fulfill({ json:{ requestId:selection.requestId, questions:[1,0,1,0,2].map((correct_answer,index) => ({
      question_text:`Practice fixture question ${index + 1}`, options:['A','B','C','D'], correct_answer,
      difficulty:selection.difficulty, explanation:'Practice fixture explanation.',
      source:{ id:'fixture', title:'Fixture course evidence', page:null },
    })) } });
  });
  result.on('page', page => {
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  });
  return result;
}
async function complete(page, answers) {
  await page.getByRole('button', { name: 'Start Practice Session' }).click();
  for (let index = 0; index < answers.length; index++) {
    await page.getByTestId(`quiz-option-${answers[index]}`).click();
    await page.getByRole('button', { name: 'Check Answer' }).click();
    await page.getByRole('button', { name: index === answers.length - 1 ? 'Finish Quiz' : 'Next Question', exact: true }).click();
  }
  await expect(page.getByText('Practice Complete!', { exact: true })).toBeVisible();
}
try {
  context = await launch();
  await context.addCookies(cookies);
  const page = await context.newPage();
  await page.goto(origin + '/quiz');
  await expect(page.getByTestId('navbar-total-xp')).toHaveText(String(startingBalance));
  const profile = await context.newPage();
  await profile.goto(origin + '/profile');
  await expect(profile.getByTestId('profile-total-xp')).toHaveText(String(startingBalance));

  // Three correct answers, two incorrect: 30 XP, not the 50 XP for a perfect quiz.
  await complete(page, [1, 0, 1, 1, 0]);
  await expect(page.getByTestId('quiz-xp-award')).toHaveText('+30');
  await expect(page.getByTestId('navbar-total-xp')).toHaveText(String(startingBalance + 30));
  await expect(profile.getByTestId('profile-total-xp')).toHaveText(String(startingBalance + 30));
  await expect(profile.getByTestId('navbar-total-xp')).toHaveText(String(startingBalance + 30));
  await page.goto(origin + '/dashboard');
  await expect(page.getByTestId('dashboard-total-xp')).toHaveText(`${startingBalance + 30} XP`);
  await page.reload();
  await expect(page.getByTestId('navbar-total-xp')).toHaveText(String(startingBalance + 30));

  // A fresh perfect attempt adds 50; a zero-score attempt adds nothing.
  await page.goto(origin + '/quiz');
  await complete(page, [1, 0, 1, 0, 2]);
  await expect(page.getByTestId('navbar-total-xp')).toHaveText(String(startingBalance + 80));
  await page.getByRole('button', { name: 'Practice Again', exact: true }).click();
  await complete(page, [0, 1, 0, 1, 0]);
  await expect(page.getByTestId('quiz-xp-award')).toHaveText('+0');
  await expect(page.getByTestId('navbar-total-xp')).toHaveText(String(startingBalance + 80));
  assert.equal(await page.evaluate(prefix => Object.keys(localStorage).filter(key => key.startsWith(prefix)).length, prefix), 3);

  // An abandoned attempt must never create a completion record.
  await page.getByRole('button', { name: 'Practice Again', exact: true }).click();
  await page.getByRole('button', { name: 'Start Practice Session' }).click();
  await page.getByTestId('quiz-option-0').click();
  await page.getByRole('button', { name: 'Check Answer' }).click();
  await page.goto(origin + '/profile');
  await expect(page.getByTestId('profile-total-xp')).toHaveText(String(startingBalance + 80));

  // Corrupt saved records are ignored without discarding valid progress.
  await page.evaluate(prefix => localStorage.setItem(prefix + 'corrupt', '{broken'), prefix);
  await page.reload();
  await expect(page.getByTestId('profile-total-xp')).toHaveText(String(startingBalance + 80));
  await context.close();
  context = await launch();
  const reopened = await context.newPage();
  await reopened.goto(origin + '/profile');
  await expect(reopened.getByTestId('profile-total-xp')).toHaveText(String(startingBalance + 80));

  // Reads can still succeed while writes fail (quota exceeded or storage policy).
  await reopened.addInitScript(() => {
    Storage.prototype.setItem = function () { throw new DOMException('Storage blocked for test', 'QuotaExceededError'); };
  });
  await reopened.goto(origin + '/quiz');
  await complete(reopened, [1, 0, 1, 0, 2]);
  await expect(reopened.getByRole('alert').filter({ hasText: 'could not be saved' })).toBeVisible();
  await expect(reopened.getByText('XP Earned (Not Saved)', { exact: true })).toBeVisible();
  await expect(reopened.getByTestId('navbar-total-xp')).toHaveText(String(startingBalance + 80));
  assert.deepEqual(errors, []);
  console.log('PASS: isolated student XP everywhere, repeat accumulation, zero score, abandoned attempts, cross-tab sync, reload/browser restart, malformed storage, failed-save messaging, and no page/hydration errors.');
} finally {
  await context?.close();
  // Verify the exact generated temporary profile stays inside the intended temp directory.
  if (dirname(resolve(profileDir)) !== resolve(tmpdir()) || !basename(profileDir).startsWith('lockdin-xp-')) throw new Error('Unexpected temporary profile path.');
  await rm(profileDir, { recursive: true, force: true, maxRetries: 3 });
}

}
