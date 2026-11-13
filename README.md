# LOCKD.IN

> **"Your semester. Your study zone. Lock in."**

An AI-powered academic companion designed exclusively for first-year Bachelor of Business Administration (BBA) students at **TAPMI Bengaluru, India**.

Inspired by platforms like AfterBoards, Knowt, and NotebookLM, but featuring an original brand identity, interaction system, and codebase.

---

## ✨ Features

- **⚔️ 1v1 Battle Arena**: Synchronized, real-time head-to-head quiz duels with server-governed 30-second timers, instant grading, and anti-cheat leaderboards.
- **📚 Subject Command Center**: Full curriculum tracking for 5 core semester 1 BBA subjects (Accounting, Business Math, Cultural Anthropology, Language & Rhetoric, Tech & Market Analysis) with interactive topic completion checkboxes.
- **🗄️ The Notes Vault**: Secure, authorized academic resource repository for professor PPTs, past exam papers, and formula sheets using private Supabase storage.
- **✨ AI Prompt Lab**: Handcrafted, hallucination-resistant prompt templates for NotebookLM, Google Gemini, and ChatGPT (5-mark answers, 10-mark breakdowns, case study teardowns).
- **🛟 Last-Night Rescue Kit**: High-yield survival kits for the night before exams, including the *Top 5 Journal Traps That Trap Freshmen* and essential definitions.
- **🏆 Topper's Corner**: Field-tested advice, preparation mistakes to avoid, and exam day habits from senior BBA batches.
- **💬 Doubt Drop**: Moderated academic Q&A forum with upvoting, accepted solutions, and contribution XP rewards.
- **🧠 Solo Quiz Arena**: Practice 5, 10, or 15 questions by topic with immediate pedagogical explanations.
- **🛡️ Complete Admin Control Center**: 13-screen administrative control system to manage subjects, syllabus, materials, AI question generation, student access, broadcast notices, and security audit logs without editing code.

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

Visit [http://localhost:3001](http://localhost:3001) in your browser. Verified Google sign-in gives students immediate access to free material. The admin panel supports your configured password or the owner Google account. Academic content currently uses sample data. See SETUP.md for required Google OAuth and student access configuration.

### 3. Run Automated Playwright Tests
```bash
npx playwright test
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
