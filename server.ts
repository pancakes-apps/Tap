import path from 'node:path';
import { ChromeLaunchError, sandboxDisabled, SandboxUnavailableError } from './services/chrome';
import { analysePage } from './services/analyser';
import { createHuggingFace, HuggingFaceAccessError, HuggingFaceUnreachableError, isRepoId } from './services/huggingface';
import { downloadModel, ModelDownloadError } from './services/model-download';
import { lookupModel, ModelLookupError } from './services/model-lookup';
import { GrammarError, type LoadedModel, type ModelRunner } from './services/model-runner';
import { createModelStore } from './services/model-store';
import { createRunManager, type Run } from './services/run-manager';
import { createRunRecords } from './services/run-record';
import scrapeModule, { PageTimeoutError } from './services/scrape';
import { UnsafeUrlError } from './services/url';
import type { PageAnalysis } from './shared/analysis';
import { LlmSettingsError, parseLlmSettings, type LlmSettings } from './shared/llm-settings';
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
  if (err instanceof ChromeLaunchError) {
    console.error(err.message, "\nChrome said:", err.cause)
    return Response.json({
      error: "Tap couldn't start its browser on this computer, so your link isn't the problem. See \"If Chrome won't start\" in the README.",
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

const ANOTHER_RUN = "Tap is already reading a page with a model. Wait for it to finish or cancel it, then try again."
const RUN_FAILED = "The model couldn't finish reading that page. Try again."
const MODEL_TOO_BIG = "Couldn't load the model on this computer. It may need more memory than is free; try a smaller size."
const CANCELLED = "You cancelled the run."
const NO_RUNTIME = "Tap can't run models on this computer. Normal scraping still works; turn LLM Assisted off to use it."
const MODEL_IN_USE = "Tap is using this model to read a page right now. Wait for the run to finish or cancel it, then delete the model."

/** The plain error for fields no grammar could be built for. */
function noGrammar(llmSettings: LlmSettings): string {
  const keys = llmSettings.fields.map((f) => f.key)
  return keys.length
    ? `Tap couldn't turn your fields (${keys.join(", ")}) into a shape the model can follow. Try other keys or types, then try again.`
    : RUN_FAILED
}

type LlmRequest = { url: string; settings: ScrapeSettings; llmSettings: LlmSettings; model: string; file: string; token?: string }

/** How an LLM run ended, and the response for it. */
type RunOutcome =
  | { end: "done"; response: Response }
  | { end: "cancelled"; response: Response }
  | { end: "error"; response: Response; message: string }

function cancelled(): RunOutcome {
  return { end: "cancelled", response: Response.json({ error: CANCELLED, cancelled: true }, { status: 409 }) }
}

/** A failed run; the progress route shows the same plain message as the response. */
async function failed(response: Response): Promise<RunOutcome> {
  const body = await response.clone().json().catch(() => null)
  return { end: "error", response, message: typeof body?.error === "string" ? body.error : RUN_FAILED }
}

/**
 * Settles like `promise`, or rejects with the signal's reason as soon as it's
 * aborted. The promise itself runs on (the scraper can't be stopped mid-page);
 * its result is dropped.
 */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  promise.catch(() => {})
  if (signal.aborted) return Promise.reject(signal.reason)
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason)
    signal.addEventListener("abort", onAbort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort))
  })
}

export function startServer(options: ServerOptions) {
  const runs = createRunManager()
  const modelDeps = createModelDeps(options)
  const scrape = options.scrape ?? scrapeModule
  const runRecords = createRunRecords(options.outputDir)
  const lookupDeps = {
    ...modelDeps,
    runner: options.runner,
    tokenConfigured: Boolean(options.hfToken),
  }

  /** GET /llm/models' answer: the models on disk and the bytes they take together. */
  function modelList() {
    const models = modelDeps.store.list()
    return { models, totalBytes: models.reduce((sum, m) => sum + m.size, 0) }
  }

  /** One LLM run, from scrape to results. Releases the model before it returns. */
  async function analyseRun(run: Run, request: LlmRequest): Promise<RunOutcome> {
    const { url, settings, llmSettings, model, file, token } = request
    const { signal } = run

    let page
    try {
      page = await untilAborted(scrape(url, settings), signal)
    } catch (err) {
      if (signal.aborted) return cancelled()
      return failed(scrapeFailed(err, url))
    }

    let modelPath
    run.stage("checking-model", "Checking the model")
    try {
      await downloadModel(model, file, modelDeps, {
        token,
        signal,
        onProgress: (p) => run.downloading(p.file, p.received, p.total),
      })
      modelPath = modelDeps.store.pathFor(model, file)!
    } catch (err) {
      if (signal.aborted) return cancelled()
      return failed(downloadFailed(err))
    }
    if (signal.aborted) return cancelled()

    run.stage("loading-model", "Loading the model")
    let loaded: LoadedModel
    try {
      loaded = await options.runner.load(modelPath, {
        cpuOnly: llmSettings.device === "cpu",
        contextSize: llmSettings.contextSize ?? undefined,
      })
    } catch (err) {
      if (signal.aborted) return cancelled()
      console.error(`Couldn't load ${model}/${file}:`, err)
      return failed(Response.json({ error: MODEL_TOO_BIG }, { status: 500 }))
    }

    try {
      if (signal.aborted) return cancelled()
      const record = runRecords.start({ url, model, file })
      const analysis = await analysePage(page.site_data_as_markdown, loaded, {
        settings: llmSettings,
        signal,
        onSection: record.write,
        onSectionStart: run.analysing,
      })
      run.stage("writing-results", "Putting the results together")
      const result: PageAnalysis = {
        ...(analysis.markdown !== undefined && { analysis_markdown: analysis.markdown }),
        ...(analysis.facts && { facts: analysis.facts }),
        ...(analysis.fields && { fields: analysis.fields }),
      }
      return { end: "done", response: Response.json({ ...page, ...result }) }
    } catch (err) {
      if (signal.aborted) return cancelled()
      if (err instanceof GrammarError) {
        console.error(`No grammar for the fields of ${url}:`, err)
        return failed(Response.json({ error: noGrammar(llmSettings) }, { status: 500 }))
      }
      console.error(`The analysis of ${url} failed:`, err)
      return failed(Response.json({ error: RUN_FAILED }, { status: 500 }))
    } finally {
      await loaded.dispose().catch((err) => console.error("Couldn't release the model:", err))
    }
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
      // Models downloaded before, newest first, with their size on disk and the total
      // (the model picker's "Your models" and name suggestions, and Settings' Models card).
      // DELETE with { model, file } deletes one and answers with the list as it is then.
      "/llm/models": {
        GET: () => Response.json(modelList()),
        DELETE: async (req) => {
          const body = await req.json().catch(() => null)
          const model = typeof body?.model === "string" ? body.model.trim() : ""
          const file = typeof body?.file === "string" ? body.file : ""
          if (!model || !file) {
            return Response.json({ error: "Send a JSON body with the \"model\" and \"file\" to delete." }, { status: 400 })
          }
          if (runs.isUsing(model, file)) {
            return Response.json({ error: MODEL_IN_USE }, { status: 409 })
          }
          if (!modelDeps.store.remove(model, file)) {
            return Response.json({ error: `Tap doesn't have ${file} of ${model}, so there's nothing to delete.` }, { status: 404 })
          }
          return Response.json({ deleted: { model, file }, ...modelList() })
        },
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
      // Body: { url, settings, llmSettings?, model, file, token? }. Returns the scrape
      // result plus analysis_markdown, facts and fields (each only when asked for). One run at a time; GET /llm/progress follows it
      // and POST /llm/cancel (or closing the request) stops it.
      "/llm/scrape": {
        POST: async (req, server) => {
          // A run takes minutes: don't let the connection time out while it works.
          server.timeout(req, 0)

          const request = await readScrapeRequest(req)
          if (request instanceof Response) return request
          const { body } = request
          const { model, file } = body
          const token = typeof body.token === "string" && body.token.trim() ? body.token.trim() : undefined

          if (typeof model !== "string" || !isRepoId(model.trim())) {
            return Response.json({ error: "Add a Hugging Face model name in \"model\", like Qwen/Qwen2.5-0.5B-Instruct-GGUF." }, { status: 400 })
          }
          if (typeof file !== "string" || !file.trim()) {
            return Response.json({ error: "Add the model file to use in \"file\". Look the model up to see its files." }, { status: 400 })
          }
          let llmSettings: LlmSettings
          try {
            llmSettings = parseLlmSettings(body.llmSettings)
          } catch (err) {
            if (err instanceof LlmSettingsError) return Response.json({ error: err.message }, { status: 400 })
            throw err
          }

          // Say so now rather than after a download the machine can't use.
          if ((await options.runner.deviceMemory()).cannotRunModels) {
            return Response.json({ error: NO_RUNTIME }, { status: 503 })
          }

          const run = runs.start({ model: model.trim(), file })
          if (!run) {
            return Response.json({ error: ANOTHER_RUN }, { status: 409 })
          }
          // A client that goes away cancels its run, like the Cancel button.
          const onClientGone = () => void runs.cancel(run.id)
          req.signal.addEventListener("abort", onClientGone)

          let outcome: RunOutcome
          try {
            outcome = await analyseRun(run, { ...request, llmSettings, model: model.trim(), file, token })
          } catch (err) {
            console.error(`The LLM run for ${request.url} failed:`, err)
            outcome = await failed(Response.json({ error: RUN_FAILED }, { status: 500 }))
          } finally {
            req.signal.removeEventListener("abort", onClientGone)
          }

          // The model is released by now, so the run can end.
          if (outcome.end === "done") run.done()
          else if (outcome.end === "cancelled") run.cancelled()
          else run.failed(outcome.message)
          return outcome.response
        }
      },
      // Where the current (or last) LLM run is: stage, detail, percent, and download or section numbers.
      "/llm/progress": {
        GET: () => Response.json(runs.progress()),
      },
      // Stops the current LLM run at whatever stage it's in and answers once it has
      // stopped and released its model. Body (optional): { runId } to cancel only that run.
      "/llm/cancel": {
        POST: async (req) => {
          const body = await req.json().catch(() => null)
          const runId = typeof body?.runId === "string" ? body.runId : undefined
          return Response.json({ cancelled: await runs.cancel(runId) })
        }
      },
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
