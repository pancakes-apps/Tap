import path from 'node:path';
import { sandboxDisabled, SandboxUnavailableError } from './services/chrome';
import { createHuggingFace, HuggingFaceUnreachableError } from './services/huggingface';
import { lookupModel, ModelLookupError } from './services/model-lookup';
import type { ModelRunner } from './services/model-runner';
import { createModelStore } from './services/model-store';
import scrapeModule, { PageTimeoutError } from './services/scrape';
import { UnsafeUrlError } from './services/url';
import { parseSettings, SettingsError } from './shared/scrape-settings';

// The Vue UI, built by `vite build` (part of `bun run start`).
const UI_DIR = path.join(import.meta.dir, 'web/dist');

/** What the server reaches outside itself. index.ts passes the real ones; tests pass fakes. */
export interface ServerOptions {
  /** 0 picks a free port. */
  port: number
  /** The model runtime (node-llama-cpp in index.ts). */
  runner: ModelRunner
  /** Folder that holds downloaded models. */
  modelsDir: string
  /** Hugging Face token from Tap's config (HF_TOKEN), if any. */
  hfToken?: string
  /** Defaults to https://huggingface.co. */
  huggingFaceUrl?: string
}

/** The Hugging Face client and model store a server with these options uses. Tests download through the same ones. */
export function createModelDeps(options: Pick<ServerOptions, "modelsDir" | "hfToken" | "huggingFaceUrl">) {
  return {
    huggingFace: createHuggingFace({ baseUrl: options.huggingFaceUrl, token: options.hfToken }),
    store: createModelStore(options.modelsDir),
  }
}

export function startServer(options: ServerOptions) {
  const modelDeps = createModelDeps(options)
  const lookupDeps = {
    ...modelDeps,
    runner: options.runner,
    tokenConfigured: Boolean(options.hfToken),
  }

  return Bun.serve({
    port: options.port,
    routes: {
      // What the UI shows about how this server runs Chrome (Settings, "Sandbox").
      "/status": {
        GET: () => Response.json({ chromeSandbox: !sandboxDisabled }),
      },
      // Looks a Hugging Face model up: its GGUF sizes, whether each fits this machine, and a suggested one.
      "/llm/model-info": {
        GET: async (req) => {
          const name = new URL(req.url).searchParams.get("name")?.trim()
          if (!name) {
            return Response.json({ error: "Add a model name, like ?name=Qwen/Qwen2.5-0.5B-Instruct-GGUF." }, { status: 400 })
          }

          try {
            return Response.json(await lookupModel(name, lookupDeps))
          } catch (err) {
            if (err instanceof ModelLookupError) {
              return Response.json({ error: err.message }, { status: err.status })
            }
            if (err instanceof HuggingFaceUnreachableError) {
              console.error(err.message, err.cause ?? "")
              return Response.json({
                error: "Couldn't reach Hugging Face. Check your internet connection and try again.",
              }, { status: 502 })
            }
            throw err
          }
        }
      },
      // Models downloaded before, newest first (the model picker's "Your models" and name suggestions).
      "/llm/models": {
        GET: () => Response.json({ models: modelDeps.store.list() }),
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
}
