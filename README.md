# LOCKD.IN

> **"Your semester. Your study zone. Lock in."**

An academic workspace for first-year Bachelor of Business Administration (BBA) students at **TAPMI Bengaluru, India**.

Inspired by platforms like AfterBoards, Knowt, and NotebookLM, but featuring an original brand identity, interaction system, and codebase.

---

## Current release status

- **Student access** requires verified Google sign-in and an approved student profile. New, pending, suspended, and banned profiles are not granted protected-content access.
- **Academic materials and Notes Vault** are part of the student workspace; document processing and private-storage behavior still require deployment-specific verification.
- **AI generation is paused** while provider, eligibility, privacy, and spending safeguards are reviewed. Do not enable student generation by changing a single provider key or flag.
- **Battle Arena and Rescue Kit** remain in the codebase, but their full staging workflows have not passed the release checks. They are marked as validation pending in the interface.
- **Checkout remains gated** to explicitly configured staging Test Mode. Live payments and Production checkout are not part of this initial release.
- Community, quizzes, subscriptions, and background processing require their own end-to-end staging verification before they are described as production-ready.

---

## 🎨 Visual Identity — Neon Study Club

- **Main Background**: Midnight Charcoal `#111218`
- **Secondary Surfaces**: Deep Slate `#1D1F26`
- **Primary Accent**: Electric Lime `#B6F36A`
- **Secondary Accent**: Soft Lavender `#A78BFA`
- **Main Text**: Off White `#F1F2F4`
- **Muted Text**: `#9B9CAA`
- **Emergency Accent**: Coral `#FF826C`

---

## 🚀 Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Start Local Development Server
```bash
npm run dev -- --port 3001
```

Visit [http://localhost:3001](http://localhost:3001) in your browser. Student access requires a verified Google identity and an approved profile. The admin panel supports its configured password or owner Google account. Set up a disposable local Supabase project before testing database-backed flows. See SETUP.md for local configuration guidance.

### 3. Run Local Automated Checks
```bash
npm run test:auth
npm run test:xp
npm run test:learning
npm run lint
npm run build
```

---

## 📖 Documentation

- [Community operations](./COMMUNITY.md) — Launch settings, moderation, and media worker setup.

- [SETUP.md](./SETUP.md) — Beginner-friendly guide for local development, Supabase, Google OAuth, and Gemini AI.
- [DEPLOYMENT.md](./DEPLOYMENT.md) — Step-by-step production deployment to Vercel.
- [ADMIN_GUIDE.md](./ADMIN_GUIDE.md) — Comprehensive guide for operating the Admin Control Center without touching code.
- [SECURITY.md](./SECURITY.md) — Zero-trust access architecture, RLS policies, and student privacy.
- [TESTING.md](./TESTING.md) — Playwright test suite and verification protocol across all 6 development stages.
- [PROGRESS.md](./PROGRESS.md) — Detailed implementation checklist and verification evidence.
