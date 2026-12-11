import path from 'node:path';
import { sandboxDisabled, SandboxUnavailableError } from './services/chrome';
import { analysePage } from './services/analyser';
import { createHuggingFace, HuggingFaceAccessError, HuggingFaceUnreachableError, isRepoId } from './services/huggingface';
import { downloadModel, ModelDownloadError } from './services/model-download';
import { lookupModel, ModelLookupError } from './services/model-lookup';
import type { LoadedModel, ModelRunner } from './services/model-runner';
import { createModelStore } from './services/model-store';
import { createRunRecords } from './services/run-record';
import scrapeModule, { PageTimeoutError } from './services/scrape';
import { UnsafeUrlError } from './services/url';
import type { PageAnalysis } from './shared/analysis';
import { parseSettings, SettingsError, type ScrapeSettings } from './shared/scrape-settings';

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
  /** Folder for the records of LLM runs (each section's raw answer). */
  outputDir: string
  /** Scrapes a page. Defaults to services/scrape.ts; tests that need a page without Chrome pass a fake. */
  scrape?: Scraper
}

export type Scraper = typeof scrapeModule

type ScrapeRequest = { url: string; settings: ScrapeSettings; body: any }

/** The URL and settings of a scrape request, or the 400 response that refuses it. */
async function readScrapeRequest(req: Request): Promise<ScrapeRequest | Response> {
  const body = await req.json().catch(() => null)
  const url = body?.url

  if (typeof url !== "string" || !url.trim()) {
    return Response.json({ error: "Send a JSON body with a \"url\" string." }, { status: 400 })
  }

  try {
    return { url, settings: parseSettings(body.settings), body }
  } catch (err) {
    if (err instanceof SettingsError) return Response.json({ error: err.message }, { status: 400 })
    throw err
  }
}

/** The response for a scrape that failed, the same on every route that scrapes. */
function scrapeFailed(err: unknown, url: string): Response {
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

/** The response for a model download that failed. */
function downloadFailed(err: unknown): Response {
  if (err instanceof ModelDownloadError) {
    return Response.json({ error: err.message }, { status: err.status })
  }
  if (err instanceof HuggingFaceAccessError) {
    return Response.json({ error: err.message }, { status: 403 })
  }
  if (err instanceof HuggingFaceUnreachableError) {
    console.error(err.message, err.cause ?? "")
    return Response.json({
      error: "Couldn't download the model from Hugging Face. Check your internet connection and try again.",
    }, { status: 502 })
  }
  throw err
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
  const scrape = options.scrape ?? scrapeModule
  const runRecords = createRunRecords(options.outputDir)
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
        POST: async (req) => {
          const request = await readScrapeRequest(req)
          if (request instanceof Response) return request

          try {
            return Response.json(await scrape(request.url, request.settings))
          } catch (err) {
            return scrapeFailed(err, request.url)
          }
        }
      },
      // Scrapes a page like /scrape, then has a local model read it: downloads the
      // model if needed, loads it, analyses the page and always releases the model.
      // Body: { url, settings, model, file, token? }. Returns the scrape result plus
      // analysis_markdown and facts.
      "/llm/scrape": {
        POST: async (req, server) => {
          // A run takes minutes: don't let the connection time out while it works.
          server.timeout(req, 0)

          const request = await readScrapeRequest(req)
          if (request instanceof Response) return request
          const { url, settings, body } = request
          const { model, file } = body
          const token = typeof body.token === "string" && body.token.trim() ? body.token.trim() : undefined

          if (typeof model !== "string" || !isRepoId(model.trim())) {
            return Response.json({ error: "Add a Hugging Face model name in \"model\", like Qwen/Qwen2.5-0.5B-Instruct-GGUF." }, { status: 400 })
          }
          if (typeof file !== "string" || !file.trim()) {
            return Response.json({ error: "Add the model file to use in \"file\". Look the model up to see its files." }, { status: 400 })
          }
          const repoId = model.trim()

          let page
          try {
            page = await scrape(url, settings)
          } catch (err) {
            return scrapeFailed(err, url)
          }

          let modelPath
          try {
            await downloadModel(repoId, file, modelDeps, { token })
            modelPath = modelDeps.store.pathFor(repoId, file)!
          } catch (err) {
            return downloadFailed(err)
          }

          let loaded: LoadedModel
          try {
            loaded = await options.runner.load(modelPath)
          } catch (err) {
            console.error(`Couldn't load ${repoId}/${file}:`, err)
            return Response.json({
              error: "Couldn't load the model on this computer. It may need more memory than is free; try a smaller size.",
            }, { status: 500 })
          }

          try {
            const record = runRecords.start({ url, model: repoId, file })
            const analysis = await analysePage(page.site_data_as_markdown, loaded, { onSection: record.write })
            const result: PageAnalysis = { analysis_markdown: analysis.markdown, facts: analysis.facts }
            return Response.json({ ...page, ...result })
          } catch (err) {
            console.error(`The analysis of ${url} failed:`, err)
            return Response.json({ error: "The model couldn't finish reading that page. Try again." }, { status: 500 })
          } finally {
            await loaded.dispose().catch((err) => console.error("Couldn't release the model:", err))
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
