# Changelog

All notable changes to Tap. Versions follow [Semantic Versioning](https://semver.org).

## 0.2.0 (Dec 22, 2026)

### Added
- LLM Assisted mode: an optional local model reads the page and gives back a summary, key points, facts and your own fields. It runs on your computer with node-llama-cpp: no API key, no account, and nothing leaves your machine except the model download from Hugging Face.
  - Model lookup with the sizes that fit this computer and a suggested one, plus gated models with a token.
  - Downloads with progress and cancel; downloaded models are kept in `models/`.
  - One run at a time, with live progress (download, loading, "Section N of M") and cancel at any stage.
  - Results in tabs (Analysis, Facts, Your fields, Page), each with copy and download (Markdown, JSON, CSV).
  - LLM settings (how the model runs, what it gives back) and your own fields (key, what to look for, type).
  - A Models card in Settings that lists models with their sizes and deletes them.
  - Routes: `GET /llm/model-info`, `GET /llm/models`, `DELETE /llm/models`, `POST /llm/scrape`, `GET /llm/progress`, `POST /llm/cancel`.
- A new UI in Vue 3 with the Pancakes theme.
- Scraper settings, saved in the browser.
- A history panel with recently scraped links.
- A first-run onboarding tour.
- Tests: 101, with `bun test`.

### Changed
- Chrome's sandbox stays on. `TAP_NO_SANDBOX=1` is the only way to turn it off (see "Running on Linux and Docker").
- The scraper checks URLs and proxies requests more safely (`pancakes-apps/Tap#8`).
- The button is now "Scrape" (was "Scrape page").
- Puppeteer 26, with a newer Chrome. If you have Node installed, it needs to be 22.12 or newer.

### Fixed
- When Chrome can't start, Tap says so instead of blaming the link.

### Thanks
- R0TPT2, whose PRs `pancakes-apps/Tap#3` and `pancakes-apps/Tap#4` started LLM Assisted mode.

## 0.1.0 (Sep 25, 2026)

- The first version: paste a link and get the page as clean Markdown or HTML, in a single-page UI served by Bun.
