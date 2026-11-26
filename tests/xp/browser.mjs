// Browser regression for the XP UI. The database scoring path is exercised by study-local --ranked-xp.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium, expect } from '@playwright/test';

export async function runXpBrowser({ origin, startingBalance = 0, cookies = [] }) {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined, headless: true });
  const answers = [1, 0, 1, 0, 2];
  const quizzes = new Map();
  let xp = startingBalance;
  const errors = [];

  async function device() {
    const context = await browser.newContext();
    await context.addCookies(cookies);
    // Keep the browser test independent of the auth fixture's intentionally empty catalog.
    // These are synthetic published records served only by this Playwright context.
    await context.route(origin + '/api/student/learning*', route => route.fulfill({ json: {
      subjects: [{ id: 'synthetic-subject', name: 'Practice Fixture', code: 'XP-TEST', slug: 'xp-test', semester: 1,
        description: '', status: 'published', sort_order: 0 }],
      chapters: [{ id: 'synthetic-chapter', subject_id: 'synthetic-subject', name: 'Practice Fixture Chapter',
        unit_number: 1, description: '', status: 'published', sort_order: 0 }],
      topics: [], resources: [], syllabi: [], syllabusItems: [], progress: [], chapterProgress: [],
      paid: true, entitlement: null,
    } }));
    await context.route(origin + '/api/student/xp', route => route.fulfill({ json: { xp } }));
    await context.route(origin + '/api/student/quiz-arena', async route => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ json: { paid: true, freeUsed: false, saved: null, resume: null } });
        return;
      }
      const { action, requestId, index, choice, difficulty } = route.request().postDataJSON();
      if (action === 'answer') {
        const quiz = quizzes.get(requestId);
        quiz.choices[index] ??= choice;
        await route.fulfill({ json: { choice: quiz.choices[index], correctAnswer: answers[index],
          explanation: 'Practice fixture explanation.', source: { title: 'Fixture course evidence', page: null } } });
      } else if (action === 'finish') {
        const quiz = quizzes.get(requestId);
        if (!quiz.completed) {
          const score = quiz.choices.filter((choice, index) => choice === answers[index]).length;
          quiz.completed = { score, total: answers.length, xp: score * 10 };
          xp += quiz.completed.xp;
        }
        await route.fulfill({ json: quiz.completed });
      } else {
        const id = requestId || randomUUID();
        quizzes.set(id, { choices: [], completed: null });
        await route.fulfill({ json: { requestId: id, feedback: {}, completed: null,
          questions: answers.map((_, index) => ({
            question_text: `Practice fixture question ${index + 1}`, options: ['A','B','C','D'], difficulty,
          })) } });
      }
    });
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
    return context;
  }

  async function complete(page, choices) {
    await page.getByRole('button', { name: 'Start Practice Session' }).click();
    for (const [index, choice] of choices.entries()) {
      await page.getByTestId(`quiz-option-${choice}`).click();
      await page.getByRole('button', { name: 'Check Answer' }).click();
      await page.getByRole('button', { name: index === choices.length - 1 ? 'Finish Quiz' : 'Next Question', exact: true }).click();
    }
    await expect(page.getByText('Practice Complete!', { exact: true })).toBeVisible();
  }

  try {
    const first = await device();
    const quiz = await first.newPage();
    await quiz.goto(origin + '/quiz');
    await expect(quiz.getByTestId('navbar-total-xp')).toHaveText(String(startingBalance));
    await complete(quiz, [1, 0, 1, 1, 0]);
    await expect(quiz.getByTestId('quiz-xp-award')).toHaveText('+30');
    await expect(quiz.getByTestId('navbar-total-xp')).toHaveText(String(startingBalance + 30));

    const second = await device();
    const profile = await second.newPage();
    await profile.goto(origin + '/profile');
    await expect(profile.getByTestId('profile-total-xp')).toHaveText(String(startingBalance + 30));
    await profile.goto(origin + '/dashboard');
    await expect(profile.getByTestId('dashboard-total-xp')).toHaveText(`${startingBalance + 30} XP`);

    await quiz.getByRole('button', { name: 'Practice Again' }).click();
    await complete(quiz, [0, 1, 0, 1, 0]);
    await expect(quiz.getByTestId('quiz-xp-award')).toHaveText('+0');
    await quiz.getByRole('button', { name: 'Practice Again' }).click();
    await quiz.getByRole('button', { name: 'Start Practice Session' }).click();
    await quiz.getByTestId('quiz-option-1').click();
    await quiz.getByRole('button', { name: 'Check Answer' }).click();
    await quiz.goto(origin + '/profile');
    await expect(quiz.getByTestId('profile-total-xp')).toHaveText(String(startingBalance + 30));
    assert.deepEqual(errors, []);
    console.log('PASS: quiz XP across browser contexts, zero-score and abandoned attempts, and profile, navbar, and dashboard totals.');
  } finally {
    await browser.close();
  }
}
