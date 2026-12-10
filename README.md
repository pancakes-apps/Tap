<div align="center">
  <img src="public/assets/favicon.png" alt="Tap" width="80" />
  <h1>Tap</h1>
  <p>A simple web scraper that taps into any site and extracts the data you need.</p>
  <p>Built with <a href="https://bun.sh">Bun</a> · <a href="https://pptr.dev">Puppeteer</a> · <a href="https://github.com/mixmark-io/turndown">Turndown</a></p>
</div>

---

## Getting Started

```bash
git clone https://github.com/pancakes-apps/tap
cd tap
bun install
bun run start
```

`bun run start` builds the UI and starts the server. The app will be running at `http://localhost:3000` (set `PORT` to change it).

### Development

```bash
bun run dev
```

Runs everything with one command: the API server (restarts when its files change) and the Vite dev server for the UI (updates instantly). Open `http://localhost:5173`; API calls are forwarded to the API server on port `3001` (set `API_PORT` to change it). Ctrl+C stops both.

| Command | What it does |
|---|---|
| `bun run dev` | API server + UI dev server, with live reload |
| `bun run start` | Build the UI, then serve the app and API on one port |
| `bun run build` | Build the UI into `web/dist` |
| `bun run typecheck` | Type-check the server (`tsc`) and the UI (`vue-tsc`) |

### Running on Linux and Docker

Tap scrapes with headless Chrome, and keeps Chrome's sandbox on: each page runs in a locked box, so a page that breaks Chrome still can't reach your files. On macOS, Windows and most Linux desktops this needs nothing from you.

A few setups can't start the sandbox. Tap then shows "Chrome's sandbox isn't available here" and the server log says why:

- **Ubuntu 23.10 and later** restrict what Chrome needs to build the sandbox. Allow it for Chrome with an AppArmor profile (see Puppeteer's [troubleshooting guide](https://pptr.dev/troubleshooting)), or for the whole machine with `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`.
- **Running as root** (many servers, some WSL setups): run Tap as a normal user instead.
- **Docker:** run the container as a normal user (`USER` in your Dockerfile).

If none of that is possible, start Tap without the sandbox:

```bash
TAP_NO_SANDBOX=1 bun run start
```

To keep it that way, put `TAP_NO_SANDBOX=1` in a `.env` file in Tap's folder instead: Bun reads it every time Tap starts. Settings, under Browser, shows whether the sandbox is on.

Only do this where you'd trust the pages you scrape, or inside a container that keeps Tap away from the rest of the machine. Tap prints a warning at startup while it's set.

### Project layout

```text
index.ts          # Bun server: API routes + serves the built UI
services/         # scraping, URL safety checks, checking proxy, Chrome launch
shared/           # scraper settings: types, defaults and checks (server and UI)
web/              # Vue 3 + Vite UI (Tailwind CSS)
├── index.html
└── src/
    ├── App.vue
    ├── components/
    └── stores/   # Pinia stores, saved in local storage (settings, scraped links)
scripts/dev.ts    # runs the API and UI dev servers together
scripts/onboarding-shots.ts  # retakes the tour's screenshots: `bun run shots` while `bun run dev` runs
```

---

## How It Works

1. Enter a URL
2. Tap fetches the page and extracts its content
3. Get the scraped data back as **HTML** or **Markdown**

HTML is converted to clean Markdown using [Turndown](https://github.com/mixmark-io/turndown), making the output easy to read, store, or pipe into other tools.

---

## Usage

### Web App

Open `http://localhost:3000` in your browser for the visual interface.

The first visit opens a short **tour** of the app; **Take the tour** at the bottom of the page opens it again.

**Settings** (top right) control the scraper: when a page counts as loaded, the timeout, JavaScript, which downloads to skip, which HTML tags to remove, the Markdown style and the user agent. They start from defaults and are saved in your browser's local storage, along with your last 20 scraped links (only the links, never the scraped pages).

### API

Send a `POST` request to `/scrape` with a JSON body:

```bash
curl -X POST http://localhost:3000/scrape \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com"}'
```

Add an optional `settings` object to change how the page is scraped. Leave out any field to keep its default; see `shared/scrape-settings.ts` for every field and its default:

```bash
curl -X POST http://localhost:3000/scrape \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com", "settings": {"waitUntil": "load", "removeTags": ["script", "style", "nav"], "markdown": {"headingStyle": "atx"}}}'
```

Invalid settings get a `400` with a plain-language `error`. A page that doesn't load within the timeout gets a `504`.

**Response:**

```json
{
  "site_data_as_html": "...",
  "site_data_as_markdown": "..."
}
```

---

## Tech Stack

| Tool | Purpose |
|---|---|
| [Bun](https://bun.sh) | Runtime & server |
| [Vue](https://vuejs.org) + [Vite](https://vite.dev) | UI and its dev server/build |
| [Tailwind CSS](https://tailwindcss.com) | Styling |
| [Pinia](https://pinia.vuejs.org) + [pinia-plugin-persistedstate](https://prazdevs.github.io/pinia-plugin-persistedstate/) | UI state, saved in local storage |
| [Puppeteer](https://pptr.dev) | Headless browser for scraping |
| [Turndown](https://github.com/mixmark-io/turndown) | HTML to Markdown conversion |

---

## License

This project is licensed under the [MIT License](LICENSE).

## Name and logo

The code is yours to use, change and share, including for commercial work. The names "Tap" and "Pancakes" and their logos aren't covered by the license: if you share a changed version, please give it its own name and icon. Talking about the app, linking to it, or saying your project is based on it is always welcome. See [TRADEMARKS.md](TRADEMARKS.md) for the details.

---

<p align="center">
  🥞 Made with ❤️ by <a href="https://usepancakes.com">Pancakes</a><br>
A stack of simple apps, built to help one pancake at a time.
</p>
