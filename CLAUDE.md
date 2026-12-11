# Tap

Bun web scraper with a Vue 3 UI. `bun run dev` runs everything for development (open `http://localhost:5173`); `bun run start` builds the UI and serves the app on `http://localhost:3000`. `bun run typecheck` checks the server and the UI; `bun test` runs the tests. Run both before you call a change done.

- **UI:** `web/` — a Vue 3 + Vite app. `web/src/style.css` holds the design system; `web/src/components/` holds the components; `web/src/api.ts` calls the server; `web/src/stores/` holds the Pinia stores, which `pinia-plugin-persistedstate` saves in local storage (`persist`). Store only small things there: settings and links, never scraped pages.
- **Backend:** `server.ts` (`startServer`: the routes, and serves the built UI), `index.ts` (starts it with the real Chrome, model runtime, `models/` and `output/` folders and `HF_TOKEN`) and `services/` (scrape, URL checks, checking proxy, Chrome launch, and the LLM Assisted services below). UI work doesn't touch these.
- **LLM Assisted services:** `huggingface.ts` (lookup and downloads), `model-lookup.ts` (sizes, fit, the suggested size), `model-download.ts` + `model-store.ts` (the `models/` folder and its registry; file names come only from what Hugging Face listed, so a crafted name can't reach outside it), `device.ts` (fit: file size plus `RUNTIME_OVERHEAD_BYTES`; `cannotRunModels` makes everything too big), `analyser.ts` (sections, prompts, the forced JSON shape, merging), `run-manager.ts` (progress, cancel), `run-record.ts` (`output/`, last 5 runs). `model-runner.ts` is the interface to the model; `llama.ts` is the only file that imports node-llama-cpp, and only `index.ts` imports it.
- **One run at a time:** `run-manager.ts` refuses a second `/llm/scrape` with a 409, and the model is always released (`dispose`) before the run ends, whether it finished, failed or was cancelled. Keep both when you change the run.
- **Tests:** `bun test`, in `tests/`. The one seam is the HTTP routes: `tests/harness.ts` starts the real server with a fake Hugging Face, a fake model runner, fake device memory (`devices`) and, when a test needs a page, a fake scraper. Everything else runs for real. Test what a client sees (responses, progress, files on disk), not internals. No test runs a real model, Chrome page or Hugging Face call.
- **Chrome:** `services/chrome.ts` is the only place that launches Chrome. Its sandbox stays on; `TAP_NO_SANDBOX=1` (shell or `.env`) is the only way to turn it off (README, "Running on Linux and Docker"). `GET /status` tells the UI whether it's on; Settings shows it read-only, since it's server config, not a browser setting. Don't add `--no-sandbox` or `--single-process` to the launch flags.
- **Shared:** `shared/scrape-settings.ts` holds the scraper settings' type, defaults and `parseSettings`. The server checks every request with it and the settings store repairs saved settings with it. A new setting goes there first, then into `services/scrape.ts` and `SettingsView.vue`. The defaults must keep Tap scraping the way it always has.
- **LLM settings:** `shared/llm-settings.ts` does the same for LLM Assisted (how the model runs, what it gives back, the user's own fields) with `parseLlmSettings`; `POST /llm/scrape` takes them as `llmSettings`, and `services/analyser.ts` builds the prompt and the forced JSON shape from them. The defaults must give exactly the prompts and results of `tests/fixtures/default-run.json`; never change that fixture to make a test pass.

## UI: reuse the design system, don't rebuild it

The UI uses the **Pancakes theme**. The source of truth is the [Pancakes Brand Guidelines V1.0](https://claude.ai/artifact/DTK3R2pizq61cCGS3ig7ew); `docs/pancakes-design-theme.md` turns it into a component spec. It is implemented once, in `web/src/style.css` (Tailwind v4 via `@tailwindcss/vite`):

- `@theme static`: tokens for colors, fonts, tracking and shadows. **Hex/rgb values live here and nowhere else.**
- `@layer base`: body defaults and the global `:focus-visible` ring.
- `@layer components`: the component classes listed below.

### Rules

1. **Reuse first.** Before writing markup, check the inventory below. A button is `.btn` / `.btn-secondary`, a field is `.input` + `.field-label`, a panel is `.card`, and so on. Add utilities only for layout (flex, gap, margins, width).
2. **Tokens only.** No raw colors (`#…`, `rgb(…)`) or stock Tailwind palette colors (`black/50`, `amber-100`, `red-600`) in templates, scripts or component `<style>` blocks. Use tokens, like `text-paragraph/70` or `bg-accent/20` (or `var(--color-…)` in a `<style>` block). A genuinely new color becomes a token in `@theme` first.
3. **Contrast.** Text is at least 4.5:1. On Batter that means Midnight (`paragraph`) at **60% opacity or more**; lower steps are for icons, borders and dividers only. Maple (`accent`) is never text on a light background.
4. **Rule of two.** When a utility combination shows up a second time, promote it to a class in `@layer components` (recipe from spec §7 if one exists) and add it to the inventory below in the same change. Repeated markup *with behavior* becomes a Vue component instead.
5. **State lives in attributes, not class swaps.** Bind `:aria-pressed`, `:aria-selected`, `:disabled`, or a radio's `checked`, and let the component class style the state. Don't toggle styling utilities with `:class`. Show and hide with `v-if` / `v-show`.
6. **Theme invariants:**
   - Batter page, Midnight text, with no pure black anywhere and no white page
   - every pressable gets the flat Flour offset shadow and the press-down
   - no blurred shadows on buttons or cards (`shadow-float` is for floating layers only; the one exception is `shadow-lift` on a hovered `.ticket`)
   - 2px borders (3px on outline buttons), `rounded-xl` for controls, `rounded-2xl` for containers, `rounded-full` for pills
   - Instrument Sans is the only typeface, scraped text included; `.display` (bold, tight tracking) is for the one big heading on a screen
   - no uppercase labels; icons come from `Icon.vue`, never a typed "→"
   - garnish colors (`golden`, `butter`, `strawberry`, `strawberry-seed`, `blueberry`, `leaf`, `cocoa`, `blush`) only in illustrations and the loader
   - keep the visible focus ring
   - motion answers an action (screen change, toggle, copy, error shake); the only ambient motion is the stack's first-load build, its blink, and the band's drips pouring when the start screen appears. Reduced motion is handled globally in `style.css`.
7. **Class names must not collide with Tailwind utilities.** For example, `.overline` is a Tailwind utility; don't name a class after one.
8. **Copy follows the brand voice:** warm, honest, plain. Errors say what happened in plain words ("Couldn't load that page. Check the URL and try again."), never codes.

### Component inventory

| Class | Use for |
|---|---|
| `.btn` | Primary action (Maple fill, Midnight label). Add `w-full` or `px-8` for sizing. |
| `.btn-secondary` | Secondary, back or cancel action, and links styled as buttons (outline, Midnight label) |
| `.btn-secondary[data-llm]` | The LLM Assisted button with a model active: Midnight fill, Batter icon. `data-llm="new"` nudges it once when a model is chosen |
| `.btn-toggle` + `aria-pressed` | Mutually exclusive button pair. The pressed button renders as primary. |
| `.btn-sm` / `.btn-lg` | Size modifiers for any button |
| `.btn-square` | Icon-only button as tall as its neighbour (the LLM Assisted button by Scrape); give it an `aria-label` |
| `.icon` | Applied by `Icon.vue`; size with `size-*` |
| `.chip` | Small pressable sticker (the "Try one" example links) |
| `.segmented` + `data-active="first|second"` > `.segmented-thumb` + `.segmented-option` (`aria-pressed`) | Two-option switch with a sliding Maple thumb. As two tabs (Settings' Scraping / LLM Assisted): `role="tablist"` on it, `role="tab"` + `aria-selected` on the options |
| `.stat` (with a `<b>` number) | A small fact about a result, e.g. "1,250 links" |
| `.code-view` > `.code-line` | Scraped text with line numbers, one `.code-line` per line |
| `.input` | Text/url/password inputs |
| `.field-label` | Label above a field (`<label for>`), 18 / bold |
| `.hint` | Helper text under a field |
| `.field-error` | Inline error text |
| `.text-link` | Inline underlined link, or a button that reads as one (the footer links) |
| `.notice` | Maple tip box |
| `.option-card` | Row wrapping a radio or checkbox. Highlights itself when checked; dashed and greyed when its input is `disabled`. |
| `.pill` + `.pill-new` / `-ok` / `-warn` / `-danger` / `-muted` / `-accent` | Small status badges |
| `.tab` + `aria-selected` | Tab buttons (`role="tab"`) |
| `.card` | Raised white panel |
| `.float-card` | White panel floating over the page, anchored under a field (the LLM Assisted picker). Uses `shadow-float`; on the band its fields look as in a `.card` |
| `.tip` | Small floating note under an info button (`role="tooltip"`), shown on hover and pinned by a click. Uses `shadow-float` |
| `.scroll-pane` | Scrollable region (max 70vh, thin scrollbar). Combine with `.card`. |
| `.display` | Big bold heading: one per screen |
| `.page-title` | Page title, 36 / semibold / −2% |
| `.section-heading` | Light editorial heading (20px → 30px, regular) |
| `.wordmark` | The "pancakes" name in text: semibold, lowercase, −2% |
| `.band` | Full-width Maple strip (the start screen hero). Inside it, `.input` is white with no ring and shows focus with a Midnight border, `.field-error` sits on a white tag, and the focus ring turns Midnight; a `.card` on the band brings back the normal field look and Maple ring. The start-screen header gets the same Maple through `data-band`. |
| `.ticket` > `.ticket-tear` | Tilted order-slip card with a dashed, notched tear line (the start screen facts). Grows a little, swings a bit further and lifts on hover. |
| `.band-drip` | Syrup drip SVG hanging off the bottom of a `.band`. It pours once when the screen appears. |
| `.card-title` | Title of a `.card` section (18 / semibold), usually with a `.hint` under it |
| `.row-list` | A list of rows split by 2px Flour lines (the history links, the Models and Your fields cards in Settings). The rows set their own padding |
| `.fact-row` | A label and its value, one per row, split by Flour lines (the result's Facts and Your fields tabs). Use inside a `<dl>`: `dt` then `dd` |
| `.token` > `.token-remove` | Removable value with an x button, like a tag name in the settings |
| `.drawer` | Side panel: a modal `<dialog>`. A sheet from the bottom on phones; on larger screens it floats in from the right, inset from the window edges, over a blurred backdrop (uses `shadow-float`) |
| `.drawer-group` (`<details>`) > `summary` | Collapsible group of rows inside a `.drawer`: chevron (first icon), name, and a `.pill` count |
| `.tour` (`data-phase`) > `.tour-card` | Onboarding tour dialog. `.tour` only places things; `.tour-card` is the visible panel (centred, a bottom sheet on phones). `data-phase="welcome"` makes the dialog full-screen over see-through, blurred Maple |
| `.tour-shot` (`data-kind="wide|card"`) | App screenshot inside a tour step |
| `.tour-dot` + `aria-current="step"` | Tour progress dot; the current one stretches into a bar |
| `.progress` > `.progress-bar` | Progress track and fill (bind `:style="{ width }"`) |

### Components

| Component | Use for |
|---|---|
| `Icon.vue` | Outline icons (`name` prop). Add new icons to its `PATHS` map (24×24, 2px stroke). |
| `PancakeStack.vue` | The Pancakes logo mark, drawn from `pancakes-assets/logo-exports/pancakes-mark.svg` and split into layers; builds itself on the first load only, then blinks. Keep its paths in step with the logo. |
| `ScrapeForm.vue` | Syrup band hero, URL form, example links, the LLM Assisted button by Scrape, its panel and the active model's name under the field (`v-model` the URL, `error` prop, `submit` event) |
| `ModelPicker.vue` | LLM Assisted panel (a `.float-card` under the link field, opened by the square sparkles button by Scrape, closed by Hide, Esc or a click outside it): an info tip by the title (this computer, what downloading means), your models (from `GET /llm/models`; a double-click uses one), model lookup with those models suggested as you type, sizes, token field for gated models. "Use this model" turns the mode on with that choice, "Turn off" at the top of the panel turns it off, and a settings button there opens Settings on LLM Assisted (`hide`, `use`, `off`, `settings` events); the token is kept in memory only. |
| `PancakeLoader.vue` | Flipping-pancake loader with the scrape steps and Cancel (`url` prop, `cancel` event). With the `llm` prop (an LLM Assisted run) it follows `GET /llm/progress` instead: the run's stages, a `.progress` bar, download bytes and "Section N of M" |
| `SettingsView.vue` | Settings screen, bound to the settings store (`back` event; `initialPart` picks the part it opens on), in two parts switched by `.tab`s, each with its own reset: Scraping, and LLM Assisted (How the model runs, What it gives back, Your fields, Models). The Models card lists the downloaded models from `GET /llm/models` (sizes on disk and the total) and deletes one through `DELETE /llm/models`, after a confirm step in the model's row. Your fields are added and edited through one form, so the store only holds valid fields |
| `NumberField.vue` | A number typed into a settings field (`v-model`, `min`, `max`, `integer`, `optional` for empty = null). Only a value in range reaches the model; otherwise it shows a `.field-error` |
| `HistoryDrawer.vue` | Side panel (modal `<dialog>`) with the recently scraped links from the history store (`v-model:open`, `scrape` event with the URL) |
| `OnboardingTour.vue` | First-run tour (after Sunny Side Up's): opens once per browser, reopened from the footer's "Take the tour". Its screenshots live in `public/onboarding/`; after a UI change run `bun run dev`, then `bun run shots` to retake them. |
| `ScrapeResultView.vue` | Result: stats, Markdown/HTML switch, copy (with fallback) and download. An LLM Assisted result gets a tab (`.tab`) for each thing the model gave back (Analysis, Facts, Your fields) and Page; copy and download take the open tab (`.md`, `.json`, `.json`/`.csv` for Your fields, `.md`/`.html`). `web/src/fields.ts` writes the fields out |
| `AnalysisView.vue` | The model's analysis Markdown shown as readable sections (`markdown` prop). Reads the analyser's fixed shape block by block into text, never as HTML |

Screens switch through the `screen` transition in `App.vue`.
