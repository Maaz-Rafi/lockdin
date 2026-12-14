# Design System — LOCKD.IN ("Lagoon & Cream")

## 1. Color Tokens

Light mode is defined on `:root`, and dark mode is defined on `[data-theme="dark"]` in [src/app/globals.css](src/app/globals.css).

| Token | Dark (`[data-theme="dark"]`) | Light (`:root`) | Usage |
|---|---|---|---|
| `--bg` | `#0B1514` | `#FBF6EA` | Page canvas |
| `--surface` | `#112321` | `#FFFDF7` | Primary cards, panels, sidebar |
| `--surface-2` | `#172C29` | `#FFFFFF` | Elevated surfaces, inputs |
| `--surface-3` | `#1E3733` | `#F3ECD9` | Hover states, subtle fills |
| `--line` | `#26403C` | `#E8DFC8` | Hairline borders |
| `--line-strong` | `#5A7C74` | `#74887F` | Strong borders, control outlines (`>= 3:1`) |
| `--text` | `#EAF3EF` | `#0B2B27` | Primary text |
| `--text-2` | `#A3B8B2` | `#4A6560` | Secondary text |
| `--text-3` | `#7C968F` | `#587069` | Captions, placeholders (`>= 4.5:1` on `--bg`/`--surface`) |
| `--accent` | `#3FD0A6` | `#046E63` | Primary brand accent & CTA |
| `--on-accent` | `#04201B` | `#FFFFFF` | Text/icons on `--accent` |
| `--accent-soft` | `rgba(63,208,166,.14)` | `rgba(4,110,99,.10)` | Active nav, subtle highlight |
| `--progress` | `#94DD8B` | `#94DD8B` | Progress rings & bars |
| `--success` | `#94DD8B` | `#1E7A3C` | Positive status |
| `--warning` | `#F2B35E` | `#8A5A00` | Warning status |
| `--danger` | `#F07C86` | `#B3261E` | Destructive / error status |
| `--gold` | `#FFE3B3` | `#7A5200` | Premium & Launch Pass text |
| `--gold-bg` | `#2B2616` | `#FFE3B3` | Premium & Launch Pass surface |
| `--gold-foil` | `linear-gradient(135deg, #FFE3B3, #C9953F)` | `linear-gradient(135deg, #FFE3B3, #C9953F)` | Premium & Launch Pass accent only |

- **Gold rule:** `--gold`, `--gold-bg`, and `--gold-foil` are reserved strictly for **Premium** and **Launch Pass** identity.

---

## 2. Typography

Loaded via `next/font/google` in [src/app/layout.tsx](src/app/layout.tsx) (no serif, no italic display headings):

- **Display & Headings:** `Bricolage Grotesque` (`700`, `800`) — `--font-display`
- **Body & UI:** `Geist` (`400`, `500`, `600`) — `--font-sans`
- **Numbers / Code:** `Geist Mono` (`500`) — `--font-mono` (with `tabular-nums`)

### Type Scale

- **Hero display (landing only):** `clamp(48px, 9vw, 112px)`, line-height `0.95`, weight `800`, tracking `-0.03em` (`.type-hero`)
- **Countdown number:** `clamp(56px, 10vw, 96px)`, `Geist Mono`, line-height `0.9`, weight `500` (`.type-countdown`)
- **Page title:** `40px` desktop / `30px` mobile, line-height `1.05`, weight `800` (`.type-page-title`)
- **Section title:** `24px` / `22px`, line-height `1.15`, weight `700` (`.type-section-title`)
- **Card title:** `18px` / `17px`, `Geist`, line-height `1.3`, weight `600` (`.type-card-title`)
- **Body:** `16px`, line-height `1.6`, weight `400`
- **Study notes:** `17px`, `max-width: 68ch`, line-height `1.7` (`.type-notes`)
- **Small:** `14px`, line-height `1.5` (`.type-small`)
- **Caption:** `12px`, line-height `1.4` (`.type-caption`) — **minimum allowed text size: `12px`**

---

## 3. Spacing, Radii & Theme Behavior

- **4px Base Spacing Scale:** `4, 8, 12, 16, 24, 32, 48, 64, 96`
- **Radii:** `8px` inputs/small controls · `12px` buttons · `16px` cards/panels · `999px` pills/avatars
- **Theme Switcher:** `System`, `Light`, and `Dark` options persisted in `localStorage` (`lockdin-theme`). `System` follows `prefers-color-scheme` with `dark` fallback, applied pre-paint via `THEME_INIT_SCRIPT` in `layout.tsx` to avoid FOUC and hydration errors.
- **Motion & Transparency:** Respects `prefers-reduced-motion: reduce` and `prefers-reduced-transparency: reduce` (`.glass-bar` falls back to solid `--surface`).
