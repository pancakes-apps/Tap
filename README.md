<div align="center">
  <img src="public/assets/favicon.png" alt="Tap" width="80" />
  <h1>Tap</h1>
  <p>A simple web scraper that taps into any site and extracts the data you need.</p>
  <p>Built with <a href="https://bun.sh">Bun</a> · <a href="https://pptr.dev">Puppeteer</a> · <a href="https://github.com/mixmark-io/turndown">Turndown</a></p>
  <p><a href="CHANGELOG.md">What's new in 0.2.0</a></p>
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
| `bun test` | Run the tests (no Chrome, model or Hugging Face needed) |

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

### If Chrome won't start

`bun install` downloads the Chrome that Tap scrapes with. If that download was cut short, Tap says it "couldn't start its browser" and the server log says why. Delete Puppeteer's download folder (`~/.cache/puppeteer`), then download Chrome again:

```bash
bunx puppeteer browsers install chrome
```

If you have Node installed, it needs to be version 22.12 or newer: Puppeteer's install step runs on it.

### Project layout

```text
index.ts          # starts the server with the real Chrome, model runtime and folders
server.ts         # API routes + serves the built UI
services/         # scraping, URL safety checks, checking proxy, Chrome launch,
                  # and LLM Assisted: Hugging Face, model store, device check, analyser, runs
shared/           # settings and API shapes used by the server and the UI
tests/            # `bun test`: drives the routes with Hugging Face and the model faked
models/           # downloaded models (LLM Assisted), ignored by git
output/           # each LLM run's raw answers, the last 5 runs, ignored by git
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
4. Optionally, have a model on your computer read it: see [LLM Assisted mode](#llm-assisted-mode)

HTML is converted to clean Markdown using [Turndown](https://github.com/mixmark-io/turndown), making the output easy to read, store, or pipe into other tools.

---

## Usage

### Web App

Open `http://localhost:3000` in your browser for the visual interface.

The first visit opens a short **tour** of the app; **Take the tour** at the bottom of the page opens it again.

**Settings** (top right) come in two parts, each with its own reset. **Scraping** controls the scraper: when a page counts as loaded, the timeout, JavaScript, which downloads to skip, which HTML tags to remove, the Markdown style and the user agent. **LLM Assisted** controls the model (see [LLM Assisted mode](#llm-assisted-mode)). Both start from defaults and are saved in your browser's local storage, along with your last 20 scraped links (only the links, never the scraped pages).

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

## LLM Assisted mode

Turn it on and Tap scrapes the page as usual, then has a language model read it for you. You get the normal Markdown and HTML, plus:

- **Analysis:** a short summary and the key points of each part of the page.
- **Facts:** what the page states, as labels and values ("Opens: 8am").
- **Your fields:** the exact things you ask for, like `price` or `opening_hours`, as JSON or CSV. A field the page doesn't have comes back empty, not made up.

Normal scraping stays the default. Nothing changes until you press the sparkles button next to **Scrape** and pick a model.

### It runs on your computer

The model runs on your own machine through [node-llama-cpp](https://node-llama-cpp.withcat.ai). No page is sent to an AI service, and there's no account or API key to set up. That also means your computer does the work: it takes disk space, memory and some patience.

- **What gets downloaded:** one model file (a `.gguf`) from [Hugging Face](https://huggingface.co), the first time you use that model and size. Small models are a few hundred MB; bigger ones are several GB. Tap downloads it once and reuses it.
- **Where it goes:** the `models/` folder in Tap's folder, with a small `registry.json` that remembers which model each file came from. A download that's cancelled or breaks off leaves nothing half-written behind. Delete models from **Settings, LLM Assisted, Models**, or delete the folder.
- **Run records:** each run's raw model answers go to `output/`, so you have a record if something goes wrong. Only the last 5 runs are kept.
- Both folders are ignored by git.

### What your computer needs

- **A Mac with Apple silicon** runs models on its GPU (Metal) and is the smoothest place to start.
- **An NVIDIA GPU** (CUDA) or another GPU (Vulkan) works on Windows and Linux.
- **No GPU** works too, on the CPU only. It's slower: a long page can take several minutes.
- **Memory:** a model needs about its file size plus 1.5 GB free. When you look a model up, Tap shows your GPU and free memory and marks every size **Fits your GPU**, **CPU only, slower** or **Too big**, and suggests one. Sizes that are too big can't be picked.
- **On a Mac, "memory free" can look tiny** (often under 200 MB). macOS keeps spare memory busy as cache and hands it back when an app asks. On Apple silicon the GPU shares that memory, and the GPU figure is the one Tap goes by, so sizes still show **Fits your GPU**.

If the model runtime can't start on your computer at all, Tap says so when you look a model up, and refuses the run before downloading anything. Normal scraping still works.

LLM Assisted isn't set up for Docker yet (GPU access and a models volume).

### Set it up

1. Run Tap (`bun run start`) and open it. `bun install` already brought the model runtime: node-llama-cpp comes ready-built for macOS, Windows and Linux.
2. Press the sparkles button next to **Scrape**.
3. Type a model name from Hugging Face and press Enter. Only GGUF models work. A small one to start with: `Qwen/Qwen2.5-0.5B-Instruct-GGUF`.
4. Pick a size (the suggested one is a good start) and press **Use this model**.
5. Scrape a page. The loader shows each step: scraping, checking the model, downloading, loading, and "Section N of M" while it reads. **Cancel** stops it at any step.
6. The result has a tab for each thing the model gave back, plus **Page**. Copy or download each one.

Only one model run happens at a time. A long page is read in parts of 300 lines, so big pages work as well as small ones.

### Gated models and your Hugging Face token

Some models (Llama, Gemma and others) are gated: you accept their licence on Hugging Face before you can download them.

1. Open the model's page on Hugging Face, sign in and accept its licence.
2. Create a **read** token at [huggingface.co/settings/tokens](https://huggingface.co/settings/tokens).
3. Either paste it into the token field Tap shows for a gated model (it's used for that run only and never saved in your browser), or put it in Tap's config so you're never asked:

```bash
cp .env.example .env
# then set HF_TOKEN=hf_... in .env
```

`.env.example` lists every setting Tap reads. Bun loads `.env` each time Tap starts; `.env` is ignored by git.

### LLM settings and your own fields

**Settings, LLM Assisted** (or the settings button in the LLM Assisted panel) holds:

- **How the model runs:** temperature, the longest answer per part, the context size, GPU or CPU only, how many lines each part has, whether each part sees the summary of the one before, how many key points and facts per part, and your own instructions added to what the model is told.
- **What it gives back:** summary and key points, facts, your fields. Turn off what you don't need and the run does less work.
- **Your fields:** a key (`price`), what to look for ("The price of one stack, in euros") and a type: text, number, yes-no or list. The model's answer is forced into that shape, so the JSON always parses. We recommend 20 fields or fewer: each one makes every answer longer, and small models get less careful with many.
- **Models:** the models you've downloaded, their sizes, and a delete button.

The defaults give exactly the results Tap gave before these settings existed.

### API

LLM Assisted has its own routes. Errors have the same shape as `/scrape`'s: a status and a plain `error`.

**Look a model up:** its sizes, whether each fits this machine and is downloaded, and a suggested size.

```bash
curl "http://localhost:3000/llm/model-info?name=Qwen/Qwen2.5-0.5B-Instruct-GGUF"
```

```json
{
  "exists": true,
  "gated": false,
  "tokenConfigured": false,
  "device": { "gpu": "metal", "vramFree": 12884901888, "ramFree": 17179869184 },
  "quants": [
    { "file": "qwen2.5-0.5b-instruct-q4_0.gguf", "quant": "Q4_0", "size": 428730208, "fit": "gpu", "downloaded": true },
    { "file": "qwen2.5-0.5b-instruct-q4_k_m.gguf", "quant": "Q4_K_M", "size": 491400032, "fit": "gpu", "downloaded": false }
  ],
  "suggestedQuant": "qwen2.5-0.5b-instruct-q4_0.gguf"
}
```

`fit` is `gpu`, `cpu`, `too-big` or `unknown` (Hugging Face didn't give a size). `device.cannotRunModels` is `true` when the model runtime can't start on this machine.

**Scrape with a model:** the same body as `/scrape`, plus the model, the file to use and, for a gated model, a `token`. It downloads the model if needed, reads the page and releases the model at the end.

```bash
curl -X POST http://localhost:3000/llm/scrape \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://example.com",
    "model": "Qwen/Qwen2.5-0.5B-Instruct-GGUF",
    "file": "qwen2.5-0.5b-instruct-q4_0.gguf",
    "llmSettings": {
      "fields": [
        { "key": "title", "description": "The page title", "type": "text" },
        { "key": "links", "description": "The text of each link", "type": "list" }
      ]
    }
  }'
```

A real answer from that small model, shortened:

```json
{
  "site_data_as_html": "...",
  "site_data_as_markdown": "...",
  "analysis_markdown": "## Section 1 of 1\n\nThis part of the page is about the domain name for use in documentation examples without needing permission. ...\n\n**Key points**\n\n- This domain is for use in documentation examples without needing permission.\n- ...",
  "facts": [{ "label": "...", "value": "..." }],
  "fields": { "title": "L'usage de ce domaine", "links": ["https://www.example.com"] }
}
```

The shape is always right; how good the values are depends on the model. example.com shows its text in six languages, and a 0.5B model mixes them up and guesses. Bigger models read pages much better, at the cost of disk, memory and time.

`llmSettings` is optional; leave out any field to keep its default. See `shared/llm-settings.ts` for every field, its default and its range. `analysis_markdown`, `facts` and `fields` each come back only when asked for. Bad settings get a `400`; another run already going gets a `409`; a machine that can't run models gets a `503`.

**Follow and stop a run:**

| Route | What it does |
|---|---|
| `GET /llm/progress` | Where the current (or last) run is: `stage`, `detail`, `percent`, and download bytes or `section` / `sections` |
| `POST /llm/cancel` | Stops the current run at any step (body `{ "runId": "..." }` to stop only that run). Closing the `/llm/scrape` request does the same |
| `GET /llm/models` | The models downloaded, with sizes and the total |
| `DELETE /llm/models` | Deletes one: body `{ "model": "...", "file": "..." }` |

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
| [node-llama-cpp](https://node-llama-cpp.withcat.ai) | Runs GGUF models locally (LLM Assisted mode) |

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
