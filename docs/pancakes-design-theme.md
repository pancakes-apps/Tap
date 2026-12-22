# Pancakes Design Theme

A portable spec of the Pancakes visual theme, first pulled from the Pancakes Flashcards app (Nuxt 4 + Tailwind CSS v3) and **updated to the [Pancakes Brand Guidelines V1.0](https://claude.ai/artifact/DTK3R2pizq61cCGS3ig7ew)**. Where the two disagree, the guidelines win: they moved the palette to Batter / Midnight / Maple / Flour, made outline-button labels Midnight, and dropped Caveat. Flashcards still uses the older values (`#FFF8F0`, `#FAAA48`, `#12205F`) until it is updated.

Tap implements this spec in `web/src/style.css`. Sections marked *(Flashcards)* describe that app's own components; Tap doesn't use them.

> **For the implementing session:** Treat the tokens in §2 as the source of truth. Define them once (CSS variables or Tailwind theme) and reference them everywhere. Don't scatter raw hex values. Tailwind class names are given alongside raw CSS values, so the spec works with or without Tailwind.

---

## 1. Character

- **Warm, cozy, tactile.** A Batter (cream) background, Midnight ink, and one Maple accent. Roughly 60% Batter, 25% Midnight, 10% Maple, 5% Flour on any screen. The mood is café or bakery (pancakes, cake, coffee), not corporate SaaS.
- **The signature is the "sticker" press effect.** Interactive surfaces have a **hard offset shadow with zero blur** in light gray, directly below the element. When pressed, the shadow disappears and the element moves down by the shadow's height, so it looks physically pushed in.
- **Light theme only.** The one deliberate exception is the "focus card" (the flashcard being studied). It's a dark Midnight panel, so the thing you're concentrating on is the only dark object on screen.
- **Soft, rounded, generous.** Radii are 12–24px, borders are 2px, and there's plenty of padding. Nothing is sharp-cornered.
- **Friendly copy.** Greetings are lowercase ("hi ahmad"). Emoji and simple glyphs stand in for many icons.

---

## 2. Color tokens

### Core palette

| Token | Brand name | Hex | Role |
|---|---|---|---|
| `background` | Batter | `#FDF0DD` | Page background. Also the fill for modals, dropdown menus, and the bottom nav. |
| `accent` | Maple | `#FCAB49` | Primary buttons, active tab and nav item, selected states. **Never text on a light background** (1.7:1). |
| `paragraph` (ink) | Midnight | `#14142E` | **All text** (no pure black anywhere), plus icon strokes and dividers (via opacity). |
| `corners` (line) | Flour | `#DDDDDD` | 2px borders on buttons, cards, inputs and modals. **Also the color of the offset shadow.** |
| `surface` | — | `#FFFFFF` | Raised cards that sit *on* the page. Use sparingly. The page itself is never white. |

Inputs use a 2px Flour border and a faint ink fill (`paragraph` at 5%).

**Garnish** (from the logo and illustrations: illustrations, stickers and loaders only, never UI backgrounds or text): Golden `#FFA528`, Butter `#FFEAA8`, Strawberry `#EF476F`, Blueberry `#3A5C8E`, Leaf `#A7C957`.

### Opacity steps (use these instead of new colors)

Hierarchy comes from opacity on ink and accent, not from extra hues.

> **Contrast:** text needs 4.5:1 (3:1 for 24px+ bold). Midnight on Batter passes at **60% and above** (60% = 4.6:1, 50% = 3.3:1), so 50% and below are for icons, borders and dividers, never text. Every focusable control gets a visible 2px Maple focus ring.

**Ink (`#14142E`)**
| Opacity | Use |
|---|---|
| 100% | Headings, body, selected rows |
| 80% | Menu item text |
| 70% | Unselected list/tree rows (→ 100% on hover) |
| 60% | Helper text, hints, modal body copy, overline labels, placeholders (the lowest step for text) |
| 50% | Inline icons |
| 40% | Icon details |
| 30% | Placeholder-ish icons, idle ✕ buttons, selectable-circle outline |
| 20% | Divider lines, underline-input borders (40% on focus) |
| 5% | Modal backdrop tint |

**Accent (`#FCAB49`)**
| Opacity | Use |
|---|---|
| 100% | Primary button fill, active nav item |
| 50% | Selected chip (mobile) |
| 40% | Border of accent info rows |
| 30% | Selected/active pill fill |
| 20% | Selected tree row, accent info row fill, avatar circle, menu item `:active` |
| 10% | Hover on rows and menu items, selected option-card fill |
| 5% | Hover on unselected option cards |

### Semantic colors

| Purpose | Value | Notes |
|---|---|---|
| Danger | `#B3261E` | Error text, destructive items (5.8:1 on Batter). Tints via opacity (`danger/10` fill, `danger/40` edge). Chosen by Tap; the guidelines leave functional colors to each product. |
| Success | `#1E7A46` | Success text and ✓ glyphs (4.8:1 on Batter). |
| *(Flashcards)* Danger button | `#EF4444` fill, `#FCA5A5` edge | Fails contrast for text; don't reuse for text. |
| Error toast bg | `#D51C394a` → `rgba(213,28,57,0.29)` | Translucent crimson |
| Info/success toast bg | `#24B1B14a` → `rgba(36,177,177,0.29)` | Translucent teal |
| Warning toast bg | `#FDDFC1` | Solid peach (e.g. "verify your email") |
| Loading overlay | `#0D0D0D` @ 70% → `rgba(13,13,13,0.7)` | Full-screen blocking loader, cream text |
| Modal backdrop | ink @ 5% + `backdrop-filter: blur(1px)` | Barely there. The modal's own shadow does the separating. |

### Status pills (spaced-repetition card states)

Outlined by default. Filled with the same color when active.

| State | Color |
|---|---|
| New | `#A5F3FC` (`cyan-200`) |
| Learning / Relearning | `#FED7AA` (`orange-200`) |
| Review | `#A7F3D0` (`emerald-200`) |

### Focus card (the one dark surface)

| Part | Value |
|---|---|
| Background | Midnight `#14142E` (Flashcards still uses `#134981`) |
| Text | `#F0EFED` (90% opacity for long-form notes) |
| Key emphasis (the answer) | Maple accent, semibold (Maple on Midnight is 9.5:1) |
| `<strong>` inside rendered notes | `#00BAFF` (bright cyan) |
| Glass elements inside | fill `white/5` → `white/15` on hover, border `white/20–30` → `white/40–50` on hover, dividers `white/10` |
| Shadow | soft white glow: `0 10px 15px -3px rgba(255,255,255,0.1), 0 4px 6px -4px rgba(255,255,255,0.1)` |

### The wordmark

"pancakes" is always lowercase Instrument Sans SemiBold with −2% tracking, in Midnight on light backgrounds and Batter on Midnight. Use the master logo file for the mark itself; never redraw it, recolor it, or place it on Maple. (The old Caveat gradient brand text is retired.)

---

## 3. Typography

### Families

| Family | Use | Load |
|---|---|---|
| **Instrument Sans** | Everything. Set on `body` and as the default sans. | `https://fonts.googleapis.com/css2?family=Instrument+Sans:ital,wght@0,400..700;1,400..700&display=swap` |
| **Söhne** | Brand headlines, social posts and brand moments only (Halbfett; Buch for quieter lines). **Not inside the apps.** Licensed from Klim; check the licence before embedding it anywhere new. | — |

Stack: `font-family: 'Instrument Sans', sans-serif;`. Monospace, where needed, is the system mono stack.

### Scale (Tailwind v3 defaults)

| Role | Size / line-height | Weight | Extra |
|---|---|---|---|
| Page title | `text-4xl`: 36px / 40px | 600 semibold | 12px below, tracking −2% |
| Section heading | `text-xl` → `md:text-3xl`: 20px → 30px | 400 regular | Large but light, so it reads like an editorial heading |
| Field label / sub-heading | `text-lg`: 18px / 28px | 700 bold | 8px below |
| Button | `text-sm`: 14px | 600 semibold | tracking +5% |
| Greeting / lead | `text-lg`: 18px | 400 | `text-transform: lowercase` |
| Body | `text-base`: 16px / 24px | 400 | |
| Secondary / UI text (most common size) | `text-sm`: 14px / 20px | 400–500 | |
| Overline label | `text-xs`: 12px / 16px | 600 | `uppercase`, `letter-spacing: 0.1em` (`tracking-widest`), ink @ 60% |
| Modal title | `text-base`: 16px | 600 | `letter-spacing: 0.025em` |
| Focus-card question | 20px → `md:` 30px | 400 | centered |
| Focus-card answer | 20px → `md:` 30px | 600 | accent color, centered |

**Weights:** semibold (600) is the workhorse by a wide margin. Then bold (700) for labels and toast titles, and medium (500) for list rows and menu items.

**Letter-spacing:** `-0.02em` for titles and the wordmark, `0.025em` (wide) for modal titles, `0.05em` (wider) for all button labels, `0.1em` (widest) for uppercase overlines.

---

## 4. Border radius

| Radius | px | Where |
|---|---|---|
| `rounded` | 4px | Inline `<code>` in rendered markdown |
| `rounded-lg` | 8px | Tree/list rows, small tag chips |
| `rounded-xl` | **12px** | **Default for controls:** buttons, inputs, dropdown menus, menu items, small info rows |
| `rounded-2xl` | **16px** | **Default for containers:** modals, panels, the focus card, raised cards, nav items, status pills, mobile folder chips |
| `rounded-3xl` | 24px | Toasts, library card tiles |
| `24px` | 24px | Dashed empty-state box |
| `rounded-full` | 9999px | Floating bottom nav bar, pill buttons on the focus card, avatars, spinners, select dots |
| `rounded-none` | 0 | Underline-style inputs only |

Rule of thumb: **controls use 12px, containers use 16px, floating messages use 24px, and pills/nav use full.**

---

## 5. Shadows

### Signature: hard offset, zero blur

All use `#DDDDDD` (the `corners` token) with **no blur and no spread**, directly below the element.

| Name | CSS | Tailwind | Used on |
|---|---|---|---|
| offset-sm | `0 2px 0 0 #DDD` | `shadow-[0_2px_0_0_#ddd]` | Secondary (outline) buttons |
| offset-md | `0 4px 0 0 #DDD` | `shadow-[0_4px_0_0_#ddd]` | Primary buttons, dropdown menus, raised white cards |
| offset-lg | `0 8px 0 0 #DDD` | `shadow-[0_8px_0_0_#ddd]` | Modals |
| offset-danger | `0 4px 0 0 #FCA5A5` | `shadow-[0_4px_0_0_#fca5a5]` | Destructive buttons |

**Press interaction** (on every button that has an offset shadow):
```css
.btn:active { box-shadow: none; transform: translateY(4px); }
/* transition: all 150ms cubic-bezier(0.4,0,0.2,1) (Tailwind `transition-all`) */
```

### Soft shadows (only for floating, non-pressable layers)

| Name | CSS | Used on |
|---|---|---|
| float | `0 20px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)` (`shadow-xl`) | Floating bottom nav, toasts, the main form panel on desktop |
| glow (dark card) | `0 10px 15px -3px rgba(255,255,255,0.1), 0 4px 6px -4px rgba(255,255,255,0.1)` | Focus card |

Never put a blurred shadow on a button. Buttons only get the flat offset.

---

## 6. Borders

- **2px is the standard width** for buttons, inputs, cards, modals, menus, pills, and the sidebar edge.
- **3px** for secondary (outline) buttons, so they hold their own without a fill.
- **1px** only for hairlines: underline inputs, dividers inside the dark card, a separator inside a chip.
- Colors: `#DDDDDD` for UI chrome. `#F0EFED` for inputs. Ink @ 20% for content dividers (e.g. the line between question and answer, `2px`, `75%` width, centered).
- Dashed: `2px dashed` accent @ 60% for empty states, and `2px dashed #F0EFED` for the file-drop zone.

---

## 7. Components

Tailwind `@apply` recipes as used in the source, followed by plain-CSS equivalents where helpful.

### Primary button

```css
.button {
    @apply w-full grid place-items-center bg-accent font-semibold
        tracking-wider border-[2px] border-corners rounded-xl
        px-3 py-2 shadow-[0_4px_0_0_#ddd] transition-all
        active:shadow-none active:translate-y-1 disabled:opacity-50
        disabled:cursor-not-allowed
}
```
Plain CSS: `background:#FCAB49; color:#14142E; font-weight:600; letter-spacing:.05em; border:2px solid #DDD; border-radius:12px; padding:8px 12px; box-shadow:0 4px 0 0 #DDD;`. Text is **ink on amber**, not white. Buttons are full-width by default. Constrain with `width: fit-content; padding-inline: 32px` when they sit inline.

### Secondary button (outline)

```css
.button-accent {
    @apply border-[3px] border-[#ddd] rounded-xl px-3 py-2
        shadow-[0_2px_0_0_#ddd] active:shadow-none
        active:translate-y-1 hover:bg-gray-200/20
        disabled:opacity-50 disabled:cursor-not-allowed
}
.button-accent p { @apply text-paragraph font-bold uppercase tracking-wider }
```
Transparent fill, **Midnight, bold, UPPERCASE** label. (Flashcards uses an amber label; the guidelines changed it because amber text on cream is 1.7:1.) Hover: `rgba(229,231,235,0.2)`. Use it for cancel, back, and toggles. A pair of language buttons is a good example: the active one is primary, the inactive one is secondary.

### Danger button

```
flex-1 grid place-items-center font-semibold tracking-wider border-[2px] border-red-300
rounded-xl px-3 py-2 shadow-[0_4px_0_0_#fca5a5] bg-red-500 text-white transition-all
active:shadow-none active:translate-y-1
```

### Text input

```css
.input {
    @apply w-full flex items-center justify-center rounded-xl border-corners border-2
        py-[.75rem] px-[1rem] bg-[#87847816] outline-0
}
/* base for all inputs/textareas */
input, textarea {
    @apply outline-0 border-2 p-4 border-[#F0EFED] break-words bg-transparent focus:outline-none
}
```
Padding is 12px/16px, radius 12px, 2px border, with a faint warm fill.

**Underline input** (inline search, "add folder" field): no fill, no side borders, `1px` bottom border in ink @ 20%, raised to ink @ 40% on focus, `border-radius: 0`, preceded by a 16px outline icon in ink @ 30%.

> ⚠️ The source app strips focus outlines everywhere (`outline: 0 !important`) and doesn't replace them. **Don't copy that.** Add a visible `:focus-visible` style in the new app, e.g. `outline: 2px solid #FCAB49; outline-offset: 2px`. The guidelines require it on every focusable control.

### Modal

- Backdrop: `fixed inset-0`, ink @ 5%, `backdrop-filter: blur(1px)`, content centered, 16px side gutter.
- Card: `bg-background border-2 border-corners rounded-2xl shadow-[0_8px_0_0_#ddd] w-full max-w-lg p-6 flex flex-col gap-5`, so 512px max width, 24px padding, 20px gap.
- Title: 16px semibold, `tracking-wide`, centered. Body: 14px, ink @ 60%, `leading-relaxed`, centered.
- Actions: a row of equal-width buttons, 12px gap. Cancel is secondary, confirm is primary or danger.
- Motion: backdrop fades, card goes `opacity 0 → 1` and `scale .95 → 1` over 200ms (ease-out in, ease-in out).

### Dropdown / action menu

- Panel: `w-52` (208px), `bg-background border-2 border-corners rounded-xl shadow-[0_4px_0_0_#ddd] p-4 space-y-4`.
- Item: `p-2 rounded-xl flex items-center gap-3 text-sm font-medium`, ink @ 80%. Hover `accent/10`, active `accent/20`. A leading emoji or glyph sits in a 20px slot.
- Destructive item: text `red-500`, hover `red-500/10`.
- Motion: fade and scale .95 → 1 over 150ms.

### Raised card on the page

`bg-white border-2 border-corners rounded-2xl shadow-[0_4px_0_0_#ddd] p-6`. For lighter info rows, drop the shadow: `bg-white border-2 border-corners rounded-xl p-3`.

### Accent info row

`px-3 py-2 rounded-xl bg-accent/20 border border-accent/40 text-sm`

### Selectable option card

Unselected: `border-2 border-corners hover:bg-accent/5`. Selected: `border-2 border-accent bg-accent/10`.

### List / tree row

`flex items-center gap-2 py-1 px-2 min-h-[3.25rem] rounded-lg transition-colors duration-150`
Idle: text ink @ 70%, hover `bg-accent/10` + ink 100%. Selected: `bg-accent/20` + ink 100%. Meta count: `text-xs tabular-nums`, ink @ 30%.

### Mobile chip

`pl-3 pr-2 py-2 rounded-2xl border-2 border-corners`, idle `bg-background`, selected `bg-accent/50`, label `text-sm font-medium`.

### Content tile (library card)

Outer: `bg-gray-200 (#E5E7EB) rounded-3xl p-3`, with a header row (`text-sm font-semibold` label plus a status pill scaled to 80%). Inner: `rounded-2xl px-5 py-5`, centered 20px text, question and answer separated by a `2px` ink @ 20% line at 75% width. Selected: bg ink @ 30%, with a round 16px select dot (filled ink when selected, ink @ 30% outline otherwise).

### Status pill

`text-xs sm:text-sm border-2 rounded-2xl px-3 py-2 w-fit`, border in the state color, fill in the same color when active.

### Toast

`w-3/4 p-5 rounded-3xl shadow-xl`, stacked top-right (`top: 64px; right: 40px`, 8px gap), background from §2 semantic colors. Title `text-lg font-bold mb-2`, message body text. Fades in over 300ms ease-out and out over 200ms ease-in.

### Floating bottom navigation (primary nav, all viewports)

- Bar: `fixed bottom-8 inset-x-0 mx-auto w-3/4 md:w-1/2 h-16 py-10 rounded-full bg-background border-2 shadow-xl flex items-center justify-around z-40`.
- Item: `flex flex-col md:flex-row items-center gap-1 md:gap-4 px-4 py-2 rounded-2xl border-2 transition-all duration-150`, with a 24px colored icon. Label `text-[10px] md:text-lg font-semibold` where shown.
- Active item: `bg-accent`.
- Page content gets `padding-bottom: 96px` on mobile so the bar never covers it.

### Focus card (dark study panel)

`bg-[#134981] text-[#F0EFED] rounded-2xl p-5 sm:p-7 min-h-[32rem] flex flex-col justify-between gap-6`, with the white glow shadow. Buttons inside are secondary buttons with **cream** label text. Pill buttons inside:
`inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded-full border border-white/30 bg-white/5 hover:bg-white/15 hover:border-white/50 active:scale-95 transition-all duration-200`. A leading ✨ rotates 12° on hover.
Nested notes panel: `bg-white/8 border border-white/15 rounded-2xl`, header strip `px-4 py-2 border-b border-white/10` with a 12px uppercase `tracking-wider` label at white/50.

### Empty state

Centered column, about 70vh tall. A doodle illustration at 50% width (or a large emoji at 30px), a 20–24px heading, a 16px subtitle, then a row of primary buttons. The dashed variant is `border-2 border-dashed border-accent/60 rounded-[24px]`.

### Loaders

- **Text loader:** one semibold line with `animate-pulse`, cycling through friendly messages every 2.25s. The app uses text rather than a spinner.
- **Inline spinner:** `w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin`. Swap white for ink on light backgrounds.
- **Blocking overlay:** full-screen `rgba(13,13,13,.7)` with the text loader in cream.

### Scrollbars

Scrollable content panes use `scrollbar-width: thin; scrollbar-color: rgb(106,106,106) transparent;`. Horizontal chip rows hide the scrollbar entirely.

### Rendered markdown (AI content)

Paragraphs `margin-bottom: .75rem` (last one 0). Lists are indented `1.25rem` with disc/decimal markers restored (set `list-style-type` explicitly, because Tailwind's preflight removes the markers). List items `margin-bottom: .25rem`. Inline code: transparent bg, `padding: .1em .35em`, 4px radius, `.875em`.

---

## 8. Layout and spacing

- Page padding: `24px` horizontal, `32px` vertical (`px-6 py-8`).
- Section rhythm: `margin-bottom: 48px` between sections, `32px` (`space-y-8`) within, 40px under section headings.
- Form rows: a single column on mobile, and `grid-template-columns: 2fr 3fr` with a 24px gap from `md` up (label/description left, control right).
- Auth screens: one centered column, `max-width: 384px` (`max-w-sm`), 32px gap, vertically centered at about 76dvh. A top bar has a close icon on the left and a language switcher plus a secondary CTA button on the right.
- Modals: 512px max. Wide modals: 672px (`max-w-2xl`).
- Container: centered, 16px padding.
- Footer: centered, `text-sm`, ink, items separated by `|`.
- **Right-to-left support:** the app ships Arabic, so use logical properties (`inset-inline-end`, `margin-inline-start`, `text-align: start`) and flip directional glyphs (›/‹, chevrons) in RTL.

---

## 9. Motion

| Duration | Use |
|---|---|
| 150ms | Hover color changes, dropdown menu open/close, nav item state, button press |
| 200ms | Modals, inline pill buttons, most transitions (the default) |
| 300ms | Toasts, larger layout transitions |

- Enter uses `ease-out` and leave uses `ease-in`.
- Patterns: fade plus scale `.95 → 1` for modals and menus. Fade plus `translateY(-4px → 0)` for inline reveals such as an "add" input sliding in. Press is `translateY(4px)` with the shadow removed. Pills use `scale(.95)` on active.
- Chevrons rotate 200ms between collapsed (-90°) and expanded (0°).

---

## 10. Icons and illustration

- **Nav icons:** colorful, flat, filled line-art PNGs with thick dark outlines and simple flat fills (yellow, sky blue, orange, gray). Shown at 24px. They're more playful than a standard icon set.
- **Inline UI icons:** outline SVGs in the Heroicons outline style (24×24 viewBox, `stroke-width: 2`, round caps and joins, `stroke: currentColor`). Shown at 16px (14px for chevrons), tinted ink @ 30–50%.
- **Emoji and glyphs as action icons:** ➕ add, ✎ rename, 🔗 share, 📦 move, ✕ delete/close, ✓ confirm, ⋯ more, ✨ AI, 📂 empty. These are an intentional part of the friendly tone.
- **Illustrations:** loose, hand-drawn **doodle line art** with uneven strokes, flat fills, and no gradients or shading. Lines are uneven, hand-drawn Midnight; fills are flat (no gradients, shading, 3D or stock art). Simsim, the Maple blob character, is the only character; fruit and motion marks are garnish. Subjects are cozy objects and people (a slice of cake with a berry, a person sipping coffee beside a giant moka pot). Use them for empty, break, "all caught up", and welcome states, at about 50% width on mobile.

---

## 11. Drop-in tokens

### CSS variables

```css
:root {
    /* core */
    --color-bg: #FDF0DD;      /* Batter */
    --color-surface: #FFFFFF;
    --color-accent: #FCAB49;  /* Maple */
    --color-ink: #14142E;     /* Midnight */
    --color-line: #DDDDDD;    /* Flour */

    /* semantic */
    --color-danger: #B3261E;
    --color-success: #1E7A46;
    --color-toast-error: rgba(213, 28, 57, 0.29);
    --color-toast-info: rgba(36, 177, 177, 0.29);
    --color-toast-warning: #FDDFC1;
    --color-overlay: rgba(13, 13, 13, 0.7);

    /* status */
    --color-state-new: #A5F3FC;
    --color-state-learning: #FED7AA;
    --color-state-review: #A7F3D0;

    /* focus card */
    --color-focus-bg: #14142E;
    --color-focus-text: #F0EFED;
    --color-focus-strong: #00BAFF;

    /* type */
    --font-sans: 'Instrument Sans', sans-serif;

    /* radius */
    --radius-sm: 8px;
    --radius-control: 12px;
    --radius-container: 16px;
    --radius-float: 24px;
    --radius-pill: 9999px;

    /* shadows */
    --shadow-offset-sm: 0 2px 0 0 var(--color-line);
    --shadow-offset-md: 0 4px 0 0 var(--color-line);
    --shadow-offset-lg: 0 8px 0 0 var(--color-line);
    --shadow-float: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1);

    /* motion */
    --dur-fast: 150ms;
    --dur-base: 200ms;
    --dur-slow: 300ms;
}

body {
    font-family: var(--font-sans);
    background-color: var(--color-bg);
    color: var(--color-ink);
}
```

### Tailwind v3 (`tailwind.config.js`), as used in Flashcards (old values)

```js
export default {
    theme: {
        extend: {
            container: { center: true, padding: { DEFAULT: '1rem' } },
            fontFamily: { sans: "'Instrument Sans', sans-serif" },
            colors: {
                background: '#FFF8F0',
                accent: '#FAAA48',
                paragraph: '#12205F',
                corners: '#DDDDDD',
            },
        },
    },
}
```

### Tailwind v4 (`@theme`) equivalent

```css
@import "tailwindcss";

@theme {
    --font-sans: 'Instrument Sans', sans-serif;
    --color-background: #FDF0DD;
    --color-accent: #FCAB49;
    --color-paragraph: #14142E;
    --color-corners: #DDDDDD;
}
```

Tap's full version, with every component class, is `web/src/style.css`.

---

## 12. Do / Don't

**Do**
- Keep the page Batter (`#FDF0DD`) and all text Midnight (`#14142E`), at 60% opacity or more.
- Give every pressable thing a flat `#DDD` offset shadow and the press-down interaction.
- Build hierarchy with opacity steps of ink and accent before adding a new color.
- Use 2px borders, 12px radius on controls, and 16px radius on containers.
- Put Midnight text on Maple buttons. Maple never sets text on a light background, outline buttons included.
- Add visible focus states, which the source app lacks.

**Don't**
- Don't use pure white or pure black as a page background or text color.
- Don't put blurred drop shadows on buttons or cards. Soft shadows are only for floating layers (nav, toasts).
- Don't add dark surfaces apart from a single "focus" panel.
- Don't use Caveat, Söhne or other display fonts inside the apps.
- Don't use garnish colors (Golden, Butter, Strawberry, Blueberry, Leaf) for UI backgrounds or text.
- Don't copy the leftovers from an older dark theme that still exist in the source: a `#141414` header, `bg-black` option tiles, `text-white/70` descriptions, and `#40077C` purple toggle sections. They aren't part of this theme.
