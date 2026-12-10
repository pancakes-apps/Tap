import path from 'node:path';
import { sandboxDisabled, SandboxUnavailableError } from './services/chrome';
import scrapeModule, { PageTimeoutError } from './services/scrape';
import { UnsafeUrlError } from './services/url';
import { parseSettings, SettingsError } from './shared/scrape-settings';

// The Vue UI, built by `vite build` (part of `bun run start`).
const UI_DIR = path.join(import.meta.dir, 'web/dist');

const server = Bun.serve({
  port: Number(Bun.env.PORT ?? 3000),
  routes: {
    // What the UI shows about how this server runs Chrome (Settings, "Sandbox").
    "/status": {
      GET: () => Response.json({ chromeSandbox: !sandboxDisabled }),
    },
    "/scrape": {
      POST: async (req) =>  {
        const body = await req.json().catch(() => null)
        const url = body?.url

        if (typeof url !== "string" || !url.trim()) {
          return Response.json({ error: "Send a JSON body with a \"url\" string." }, { status: 400 })
        }

        let settings
        try {
          settings = parseSettings(body.settings)
        } catch (err) {
          if (err instanceof SettingsError) return Response.json({ error: err.message }, { status: 400 })
          throw err
        }

        try {
          const siteData = await scrapeModule(url, settings)
          return Response.json(siteData)
        } catch (err) {
          if (err instanceof UnsafeUrlError) {
            return Response.json({ error: err.message }, { status: 400 })
          }
          if (err instanceof PageTimeoutError) {
            return Response.json({ error: err.message }, { status: 504 })
          }
          if (err instanceof SandboxUnavailableError) {
            console.error(err.message, "\nChrome said:", err.cause)
            return Response.json({
              error: "Tap couldn't start its browser on this computer: Chrome's sandbox isn't available here. See \"Running on Linux and Docker\" in the README.",
            }, { status: 500 })
          }

          console.error(`Scrape failed for ${url}:`, err)
          return Response.json({ error: "Couldn't load that page. Check the URL and try again." }, { status: 502 })
        }
      }
    }
  },
  // Everything else is the UI: a built file if one matches, otherwise index.html.
  async fetch(req) {
    const { pathname } = new URL(req.url)
    const filePath = path.join(UI_DIR, pathname)
    if (filePath.startsWith(UI_DIR + path.sep)) {
      const file = Bun.file(filePath)
      if (await file.exists()) return new Response(file)
    }

    const index = Bun.file(path.join(UI_DIR, 'index.html'))
    if (await index.exists()) return new Response(index)
    return new Response("The UI isn't built. Run `bun run start` (or `bun run dev` while developing).", { status: 503 })
  },
})

console.log(`Listening on ${server.url}`)
if (sandboxDisabled) {
  console.warn("TAP_NO_SANDBOX is set: Chrome runs without its sandbox, so a page that breaks Chrome could reach this machine's files. Use it only where the sandbox can't start, ideally inside a container.")
}
