# Design v1 — "dark" (archived 2026-12-18)

The first visual design of the app, kept so it can be restored exactly. The files here are
copies; they are not compiled.

| File | Restores |
|---|---|
| `styles.css` | `src/styles.css` (all colours, type, spacing, components) |
| `primitives.tsx` | `src/ui/primitives.tsx` (logo, icons, signal bars, sheets) |
| `main.tsx` | `src/main.tsx` (font imports, flag-font polyfill) |
| `index.html` | `index.html` (theme colour, title) |
| `favicon.svg` | `public/favicon.svg` |
| `screenshots/` | How it looked on a phone (390 px) and a desktop (1366 px) |

**To go back:** copy those files over their counterparts. The fonts must also be installed:
`npm install @fontsource/figtree @fontsource/barlow-semi-condensed`. Strings and layout
structure live in the components and `src/i18n/es.ts` and were not part of the design change.

## Spec

- **Mood:** dark, quiet, mobile-first, no dashboard look. Amber marks what you tune
  (frequencies), teal marks how well it will sound (quality, links).
- **Colours:**

  | Token | Value | Use |
  |---|---|---|
  | background | `#090d14` | page, with a soft blue radial glow at the top |
  | surfaces | `#10161f` / `#151d29` / `#1b2533` | cards, inputs, selected states |
  | text | `#edf1f6` | main text |
  | muted / faint text | `#9ba8ba` / `#6a778b` | secondary text |
  | amber | `#f3b85e` | frequencies, storm notice |
  | teal | `#5fd3c4` | signal bars, links |
  | borders | `rgba(160,178,204,0.11 / 0.22)` | card and input borders |

- **Type:**
  - UI: Figtree, 17 px base.
  - Display: Barlow Semi Condensed 600. Used for the title (30–42 px), the brand and very
    large frequencies (~52 px on phones).
  - Section labels: uppercase and letter-spaced.
- **Shapes:**
  - Rounded cards (18 px radius) with a 1 px border.
  - Pill chips ("SW · AM").
  - 44–48 px touch targets.
  - A segmented control for the language filter.
  - Bottom sheets (native `<dialog>`) on phones, centred dialogs on desktop.
- **Logo:** two ionospheric hops over the curve of the Earth, with a teal start dot and an
  amber end dot.
