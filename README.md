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

### Project layout

```text
index.ts          # Bun server: API routes + serves the built UI
services/         # scraping, URL safety checks, checking proxy
web/              # Vue 3 + Vite UI (Tailwind CSS)
├── index.html
└── src/
    ├── App.vue
    └── components/
scripts/dev.ts    # runs the API and UI dev servers together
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

### API

Send a `POST` request to `/scrape` with a JSON body:

```bash
curl -X POST http://localhost:3000/scrape \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com"}'
```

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
