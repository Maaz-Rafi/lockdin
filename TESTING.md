# LOCKD.IN — Testing & Quality Assurance Protocol

LOCKD.IN implements the **Playwright Verification Protocol** across all six lifecycle stages of web development.

---

## 1. Running Automated End-to-End Tests

To execute the automated Playwright test suite against the local development server:

```bash
cd "lockdin"
npx playwright test
```

To run with visual browser UI:
```bash
npx playwright test --ui
```

To view HTML test reports:
```bash
npx playwright show-report
```

---

## 2. Test Suite Coverage

The test suite (`tests/e2e/battle-arena.spec.ts`) verifies:

- **Stage 1 (Boot & Scaffolding)**:
  - HTTP 200 OK status on homepage
  - Valid `<title>` and responsive `<meta name="viewport">`
  - Zero unhandled JavaScript exceptions and zero console errors

- **Stage 2 (Layout & Asset Integrity)**:
  - Brand header landmark visibility
  - Hero bento grid rendering
  - Contrast and typography adherence (Midnight Charcoal `#111218`, Electric Lime `#B6F36A`)

- **Stage 3 (Interactivity & State Management)**:
  - Client-side routing between Landing, Dashboard, and Subject hubs
  - Topic completion checkbox state tracking
  - Document preview modal dismiss and activation

- **Stage 4 (Responsive & Viewport Testing)**:
  - Validated across Mobile (`Pixel 5`, 393x851) and Desktop (1280x720)
  - Bottom navigation bar on mobile viewports

- **Stage 5 (Authoritative 1v1 Battle Arena Flow)**:
  - Room generation (6-character code)
  - Waiting lobby participant ready checks
  - Synchronized countdown (`3, 2, 1, LOCK IN!`)
  - Server-enforced 30-second timer
  - Submission of MCQ choice for Financial Accounting Journal Entries
  - Answer reveal and authoritative explanation display
  - Results finalization and bounded XP award

- **Stage 6 (Admin Console Operations)**:
  - Navigation across Admin Overview, Users, Questions, and Audit Logs
  - Verification of seeded Accounting question bank (10 Medium MCQs)
  - Inspection of security audit trail

