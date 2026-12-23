# Design System — LOCKD.IN ("Orange leads, slate supports")

## 1. Color Tokens

Light mode is defined on `:root`, and dark mode is defined on `[data-theme="dark"]` in [src/app/globals.css](src/app/globals.css).

| Token | Dark (`[data-theme="dark"]`) | Light (`:root`) | Usage |
|---|---|---|---|
| `--bg` | `#151D25` | `#F4F6F8` | Page canvas |
| `--surface` | `#202B36` | `#FFFFFF` | Primary cards, panels, sidebar |
| `--surface-2` | `#2A3846` | `#DCE6EC` | Tinted surfaces, inputs |
| `--surface-3` | `#314152` | `#EBF0F4` | Hover states, subtle fills |
| `--line` | `#3A4A5A` | `#B7C8D3` | Hairline borders |
| `--line-strong` | `#6A7F94` | `#6D8292` | Strong borders, control outlines |
| `--text` | `#F4F6F8` | `#202B36` | Primary text |
| `--text-2` | `#9FB1C0` | `#5B6B7A` | Secondary text |
| `--text-3` | `#90A4B5` | `#4E5E6C` | Captions, placeholders |
| `--accent` | `#FF9F1C` | `#FF9F1C` | **Orange leads**: main buttons, progress, icons, focus rings, active borders |
| `--on-accent` | `#202B36` | `#202B36` | Text/icons on `--accent` |
| `--accent-soft` | `#352C1F` | `#FFEACC` | Active nav, highlights, quick checks |
| `--amber-soft-text` | `#FFE3B3` | `#202B36` | Text on `--accent-soft` |
| `--accent-text` | `#FF9F1C` | `#8F4F00` | Orange text and links (never use `--accent` for small text on white) |
| `--progress` | `#FF9F1C` | `#FF9F1C` | Progress rings and bars |
| `--blue` | `#8FB0CB` | `#4F7391` | Supporting colour: info tags and charts only |
| `--blue-soft` | `rgba(143, 176, 203, 0.16)` | `rgba(79, 115, 145, 0.12)` | Background of info tags |
| `--success` | `#2FA67A` | `#2FA67A` | Positive status |
| `--warning` | `#FF9F1C` | `#E88A00` | Warning status |
| `--danger` | `#E5484D` | `#E5484D` | Destructive / error status |
| `--gold` | `#FFE3B3` | `#7A5200` | Premium & Launch Pass text |
| `--gold-bg` | `#2A251B` | `#FFEACC` | Premium & Launch Pass surface |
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
