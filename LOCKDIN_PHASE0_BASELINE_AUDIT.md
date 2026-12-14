# LOCKD.IN — Phase 0 Baseline Audit Report (Before Redesign)

**Date:** 2026-12-14  
**Branch:** `redesign/lagoon-cream` (branched from `prod-fixes` at `d2a513e`; `antigravity/final-launch` untouched at `c1f6991`)  
**Scope:** Strictly read-only baseline inspection (zero edits to application code, CSS, routes, APIs, or database files).  
**Method:** Dual-agent Impeccable evaluation (Assessment A: `0ee97165-4e5a-4e4f-a956-7da95d2bfb78` · Assessment B: `2f160433-b4c1-4857-bbbf-c5f045cfd6fa`) + Playwright `1440×900` & `360×800` captures.

---

## 1. Git & Environment Baseline

- **Project Root:** `C:\Users\MAAZ RAFI\Downloads\Study Builder\lockdin-antigravity`
- **Current Branch:** `redesign/lagoon-cream` (HEAD `d2a513e Remove Study Companion output size bottlenecks and expand limits to 16k tokens`)
- **Pre-existing Working Tree Items (Preserved Untouched):**
  - 4 modified documentation files (`LOCKDIN_FULL_FUNCTIONALITY_REPORT.md`, `LOCKDIN_PRODUCTION_READINESS.md`, `LOCKDIN_STUDY_COMPANION_MIGRATION_RECONCILIATION.md`, `LOCKDIN_STUDY_COMPANION_REPAIR_REPORT.md`)
  - 20 untracked `LOCKDIN_*.md` / `LOCKDIN_*.sql` files, plus `PRODUCT.md`, `.agents/`, and `skills-lock.json`
  - Zero dirty files under `src/`, `worker/`, `deploy/`, or `supabase/`.

---

## 2. Architecture, Styling & Route Inventory

- **Framework & Package Manager:** Next.js `16.4.5` (App Router), React `19.3.0`, TypeScript `^5`, **npm** (`package-lock.json`).
- **Styling Method:** Tailwind CSS v4 (`@import "tailwindcss";` + `@theme` in `src/app/globals.css`).
- **Theme Architecture:** Dark-only (`<html className="dark antialiased">` in `src/app/layout.tsx`, `themeColor: "#111218"`). No Light theme, no `[data-theme]` toggle, and no `prefers-color-scheme` handler exist on `prod-fixes`.
- **Colors & Fonts:**
  - `src/app/globals.css` defines dark `:root` tokens (`#111218`, `#1D1F26`, `#B6F36A`, `#A78BFA`, `#FF826C`), while components bypass them with hard-coded hexes (`#111218`, `#1D1F26`, `#2A2C35`, `#B6F36A`, `#A78BFA`, `#FF826C`, `#20171c`, `#B0B1BE`, `#BFC0CC`) and `src/lib/constants.ts` duplicates color tokens.
  - Fonts rely on a system sans stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, ...`) with no `next/font/google` (`Bricolage Grotesque`, `Geist`, `Geist Mono`) configured.
- **Route Surface (`55` `page.tsx` routes total):**
  - **Student (`29`):** `/dashboard`, `/subjects`, `/subjects/[slug]`, `/subjects/[slug]/chapters/[chapterId]`, `/subjects/syllabus`, `/vault`, `/study-companion`, `/prompts`, `/rescue-kit`, `/rescue-kit/attempt/[id]`, `/toppers`, `/doubts`, `/quiz`, `/arena`, `/arena/create`, `/arena/join`, `/arena/[roomId]`, `/arena/[roomId]/results`, `/leaderboard`, `/community`, `/community/moderation`, `/offline-packs`, `/premium`, `/my-subscription`, `/subscription-required`, `/profile`, `/settings`, `/notifications`, `/feedback`.
  - **Admin (`21`):** `/admin`, `/admin/semesters`, `/admin/subjects`, `/admin/syllabus`, `/admin/exams`, `/admin/resources`, `/admin/content`, `/admin/questions`, `/admin/battles`, `/admin/rescue-kit`, `/admin/study-companion`, `/admin/prompts`, `/admin/ai-management`, `/admin/toppers`, `/admin/doubts`, `/admin/community`, `/admin/memberships`, `/admin/users`, `/admin/student-feedback`, `/admin/audit-logs`, `/admin/settings`.
  - **Public / Auth (`5`):** `/`, `/login`, `/admin-login`, `/access-pending`, `/privacy`.

---

## 3. Baseline Screenshots & Accessibility Scope

| Route | `1440×900` | `360×800` | Result |
|---|---|---|---|
| `/` (Landing) | `baseline-landing-1440.png` | `baseline-landing-360.png` | HTTP `200`, `overflow=false` |
| `/login` | `baseline-login-1440.png` | `baseline-login-360.png` | HTTP `200`, `overflow=false` |
| `/admin-login` | `baseline-admin-login-1440.png` | `baseline-admin-login-360.png` | HTTP `200`, `overflow=false` |
| `/dashboard` | — | — | Redirects to `/access-pending` without authenticated student session |
| `/rescue-kit` | — | — | Redirects to `/access-pending` without authenticated student session |
| `/premium` | — | — | Redirects to `/access-pending` without authenticated student session |

> **Note:** Light-mode screenshots could not be captured because only dark mode exists on `prod-fixes`. Authenticated views (`/dashboard`, `/rescue-kit`, `/premium`) were audited at the source-code level; no visual layout claims were invented for unrendered states.

*(Screenshots saved in conversation artifact folder: `C:\Users\MAAZ RAFI\.gemini\antigravity\brain\8a4385dc-37c1-437d-9d46-823cad27fb8e\baseline-*.png`.)*

---

## 4. Impeccable Audit Score (Assessment B — Code-Level)

| # | Dimension | Score | Key Finding |
|---|---|---|---|
| 1 | Accessibility | `2/4` | `<12px` text (`10px`/`11px`), `#A78BFA` badge contrast `~4.31:1`, `--dim` `2.70–3.08:1`, missing progressbar ARIA & skip link |
| 2 | Performance | `3/4` | `animate-pulse` + `blur-3xl`, `transition-all`, unguarded `focus` polling, `<img>` missing dimensions |
| 3 | Theming | `1/4` | Dark-only lock-in (`className="dark"`), hard-coded hexes everywhere, 3 conflicting muted grays |
| 4 | Responsive Design | `3/4` | `<44px` touch targets, `overflow-x: hidden` on `html, body` breaking `position: sticky` |
| 5 | Implementation Integrity | `2/4` | Dead `animate-in fade-in` classes, nested bordered cards, duplicated button/panel constants, minified `StudentRescue.tsx` |
| **Total** | | **`11/20`** | **Acceptable (significant work needed)** |

---

## 5. Impeccable Critique Summary (Assessment A)

| Surface | Design Specificity | Cognitive Load | Nielsen Score | Top P1 Issues |
|---|---|---|---|---|
| **Dashboard** (`dashboard/page.tsx`) | Mixed / SaaS template | High (`4/8` fails) | `24/40` | `useDashboardCatalog()` ignores loading/error (`D-F1`); duplicate Rescue Kit card + contradictory `URGENT` colors (`D-F3`); 4 equal-weight launcher tiles + `<12px` badges; `Navbar.tsx:116` hardcodes `Sem 1` |
| **Rescue Kit** (`StudentRescue.tsx`) | Product-specific, rough UI | High (`5/8` fails) | `24/40` | Unstyled subscription fallback (`R-F1`); blocking `window.confirm()` (`R-F2`); missing `{selected}/{choose}` counter (`R-F3`); `WrittenExam` palette relies on `aria-label` only (`R-F4`) |
| **Premium** (`MembershipPage.tsx`) | Functional wireframe | Moderate (`3/8` fails) | `24/40` | Selected plan not highlighted & review mounts off-screen (`P-F1`); hardcoded `"(Test Mode)"` copy (`P-F4`); 3 redundant Launch Trial boxes + hidden plans (`P-F7`); unstyled `<ul>` / `<details>` |

Also in the shared shell (`Sidebar.tsx`, `Navbar.tsx`, `LaunchBanner.tsx`): **11** flat sidebar links under one `"Study Zone"` label, `28×28px` banner dismiss button (`<44px`), and dead `animate-in fade-in` classes in `PageShell.tsx`.

---

## 6. Ranked Priorities (Mapped to Redesign Phases)

1. **P1 — Token & Theme Foundation (Phase 1):** Replace dark-only hard-coded hexes with Lagoon & Cream `:root` / `[data-theme="dark"]` tokens, `next/font` (`Bricolage Grotesque`, `Geist`, `Geist Mono`), pre-paint System/Light/Dark script, `overflow-x: clip`, `>= 12px` text floor, and `4.5:1` / `3:1` contrast fixes.
2. **P1 — App Shell & Navigation Restructure (Phase 2):** Group 11 flat links into `Learn` / `Play` / `Together`, fix `Navbar.tsx` semester label, enforce `44px` touch targets, `64px` top bar + `Ctrl+K`, and mobile drawer/bottom bar.
3. **P1 — Dashboard & Rescue Kit Hierarchy (Phase 3):** Establish hero countdown + single `Lock in` CTA, eliminate duplicate Rescue cards and `10px` badges, add catalog error/loading states, replace `confirm()` / raw `<details>` in Rescue Kit, and add sticky/sheet checklist feedback.
4. **P1/P2 — Remaining Student & Admin Surfaces (Phase 4):** Apply Lagoon & Cream tokens across all remaining student and 21 admin screens with `14px` / `40px` admin density and stress-test overflow/empty/error states.
5. **P1/P2 — Premium & Launch Pass Experience (Phase 5):** Consolidate trial status, highlight selected plan, implement `data-tier` presentation, one-time Unlock choreography, `1.6:1` Membership Card, and persistent `LOCKD+` identity.
6. **P2 — Landing Page & Final Polish/Audit (Phases 6–7):** Lagoon & Cream landing page with real-component 3-card collage, alternating feature rows, and full contrast/a11y/Playwright re-audit against this Phase 0 baseline.
