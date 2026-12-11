import type { ScrapeSettings } from "../../shared/scrape-settings"
import type { LlmSettings } from "../../shared/llm-settings"
import type { InstalledModel, ModelLookup } from "../../shared/model-lookup"
import type { PageAnalysis } from "../../shared/analysis"
import type { RunProgress } from "../../shared/run-progress"

export interface ScrapeResult extends Partial<PageAnalysis> {
  site_data_as_html: string
  site_data_as_markdown: string
}

const SERVER_DOWN = "Couldn't reach Tap's server. Check that it's running."

/**
 * Calls `POST /scrape`. Throws an Error whose message is safe to show the user,
 * or a DOMException named "AbortError" if `signal` cancels it.
 */
export async function scrape(url: string, settings: ScrapeSettings, signal?: AbortSignal): Promise<ScrapeResult> {
  let res: Response
  try {
    res = await fetch("/scrape", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, settings }),
      signal,
    })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new Error(SERVER_DOWN)
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || "Something went wrong while scraping.")
  return data
}

export interface LlmRunChoice {
  /** Hugging Face model name. */
  model: string
  /** The size's file name in that model. */
  file: string
  /** For a gated model, if one was typed in. Sent for this run only. */
  token?: string
  /** How the model runs and what it gives back (Settings, LLM Assisted). */
  llmSettings: LlmSettings
}

/**
 * Calls `POST /llm/scrape`: scrapes the page, then has the local model read it.
 * Resolves with the scrape result plus `analysis_markdown`, `facts` and `fields`,
 * each only when the LLM settings ask for it. Follow it
 * with getRunProgress(). Throws an Error whose message is safe to show the user,
 * or a DOMException named "AbortError" if `signal` cancels it.
 */
export async function scrapeWithAnalysis(
  url: string,
  settings: ScrapeSettings,
  choice: LlmRunChoice,
  signal?: AbortSignal,
): Promise<ScrapeResult> {
  let res: Response
  try {
    res = await fetch("/llm/scrape", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, settings, ...choice }),
      signal,
    })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new Error(SERVER_DOWN)
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || "The model couldn't finish reading that page. Try again.")
  return data
}

/** Calls `GET /llm/progress`: where the current LLM run is. Null when the server can't say. */
export async function getRunProgress(signal?: AbortSignal): Promise<RunProgress | null> {
  try {
    const res = await fetch("/llm/progress", { signal })
    if (!res.ok) return null
    const data = await res.json()
    return typeof data?.stage === "string" ? data : null
  } catch {
    return null
  }
}

/** Calls `POST /llm/cancel`. Resolves once the run has stopped (or there was none). Never throws. */
export async function cancelRun(): Promise<void> {
  try {
    await fetch("/llm/cancel", { method: "POST" })
  } catch {
    // The server is gone, and the run with it.
  }
}

export interface ServerStatus {
  /** False when Tap was started with TAP_NO_SANDBOX (see the README). */
  chromeSandbox: boolean
}

/** Calls `GET /status`. Returns null when the server can't be reached. */
export async function getServerStatus(): Promise<ServerStatus | null> {
  try {
    const res = await fetch("/status")
    if (!res.ok) return null
    const data = await res.json()
    return typeof data?.chromeSandbox === "boolean" ? data : null
  } catch {
    return null
  }
}

/**
 * Calls `GET /llm/model-info`: the model's sizes, how each fits this computer and
 * a suggested one. Throws an Error whose message is safe to show the user, or a
 * DOMException named "AbortError" if `signal` cancels it.
 */
export async function lookupModel(name: string, signal?: AbortSignal): Promise<ModelLookup> {
  let res: Response
  try {
    res = await fetch(`/llm/model-info?name=${encodeURIComponent(name)}`, { signal })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new Error(SERVER_DOWN)
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || "Something went wrong while looking that model up.")
  return data
}

export interface ModelList {
  /** Newest first. */
  models: InstalledModel[]
  /** Bytes the models take on disk together. */
  totalBytes: number
}

function isModelList(data: any): data is ModelList {
  return Array.isArray(data?.models) && typeof data.totalBytes === "number"
}

/** Calls `GET /llm/models`: the models on this computer and their total size. Null when the server can't say. */
export async function getModels(signal?: AbortSignal): Promise<ModelList | null> {
  try {
    const res = await fetch("/llm/models", { signal })
    if (!res.ok) return null
    const data = await res.json()
    return isModelList(data) ? data : null
  } catch {
    return null
  }
}

/** The models downloaded before, newest first. Empty when the server can't say. */
export async function listModels(signal?: AbortSignal): Promise<InstalledModel[]> {
  return (await getModels(signal))?.models ?? []
}

/**
 * Calls `DELETE /llm/models`: deletes one downloaded model file. Resolves with the
 * list as it is afterwards. Throws an Error whose message is safe to show the user.
 */
export async function deleteModel(model: string, file: string): Promise<ModelList> {
  let res: Response
  try {
    res = await fetch("/llm/models", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, file }),
    })
  } catch {
    throw new Error(SERVER_DOWN)
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok || !isModelList(data)) throw new Error(data.error || "Couldn't delete that model. Try again.")
  return data
}
