import type { ScrapeSettings } from "../../shared/scrape-settings"
import type { InstalledModel, ModelLookup } from "../../shared/model-lookup"

export interface ScrapeResult {
  site_data_as_html: string
  site_data_as_markdown: string
}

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
    throw new Error("Couldn't reach Tap's server. Check that it's running.")
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || "Something went wrong while scraping.")
  return data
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
    throw new Error("Couldn't reach Tap's server. Check that it's running.")
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || "Something went wrong while looking that model up.")
  return data
}

/** Calls `GET /llm/models`: the models downloaded before, newest first. Empty when the server can't say. */
export async function listModels(signal?: AbortSignal): Promise<InstalledModel[]> {
  try {
    const res = await fetch("/llm/models", { signal })
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data?.models) ? data.models : []
  } catch {
    return []
  }
}
