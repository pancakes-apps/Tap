// Starts Tap's real server for a test, with the outside world faked at its boundary:
// a fake Hugging Face (an HTTP server), a fake model runner and fake device memory,
// and a models folder in a temp dir. Tests talk to Tap only through its HTTP routes.

import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { createServer, type AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"
import type { DeviceMemory } from "../services/device"
import type { AnswerOptions, LoadOptions, ModelRunner } from "../services/model-runner"
import { downloadModel, type DownloadModelOptions } from "../services/model-download"
import { createModelDeps, startServer, type Scraper } from "../server"

export const GB = 1e9

/** A model as the fake Hugging Face serves it. */
export interface FakeModel {
  gated?: false | "auto" | "manual"
  /** For a gated model: whether the owner of FAKE_TOKEN accepted its licence. Defaults to true. */
  licenceAccepted?: boolean
  files: { name: string; size?: number }[]
}

/** The only token the fake Hugging Face accepts. */
export const FAKE_TOKEN = "hf_fake_good_token"

/** Every file the fake serves is this many bytes, sent in chunks of CHUNK_BYTES. */
export const FILE_BYTES = 64 * 1024
const CHUNK_BYTES = 4 * 1024

/** The bytes the fake serves for a file. */
export function fakeFileBytes(file: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(FILE_BYTES)
  const seed = new TextEncoder().encode(file)
  for (let i = 0; i < bytes.length; i++) bytes[i] = seed[i % seed.length]!
  return bytes
}

/** The machine the fake runner reports. */
export const devices = {
  gpu: (vramFree: number, ramFree = 16 * GB): DeviceMemory => ({ gpu: "metal", vramFree, ramFree }),
  cpuOnly: (ramFree: number): DeviceMemory => ({ gpu: false, vramFree: 0, ramFree }),
  /** node-llama-cpp couldn't start here, so no model can run, whatever memory is free. */
  noRuntime: (ramFree = 16 * GB): DeviceMemory => ({ gpu: false, vramFree: 0, ramFree, cannotRunModels: true }),
}

export interface FakeHuggingFace {
  url: string
  /** Repo ids the fake has been asked about, in order. */
  requests: string[]
  /** Authorization headers it was sent, in order. */
  authHeaders: (string | null)[]
  /** Make it answer every request with this status (e.g. 503), or null to answer normally. */
  failWith: number | null
  /** File downloads it was asked for ("owner/name/file"), in order. */
  downloads: string[]
  /** Break every download off after this many bytes, or null to send whole files. */
  breakDownloadsAfter: number | null
  /** Wait this long between chunks of a download, so a test can cancel one mid-way. */
  chunkDelayMs: number
  stop(): Promise<void>
}

export async function startFakeHuggingFace(models: Record<string, FakeModel>): Promise<FakeHuggingFace> {
  const fake: FakeHuggingFace = {
    url: "",
    requests: [],
    authHeaders: [],
    failWith: null,
    downloads: [],
    breakDownloadsAfter: null,
    chunkDelayMs: 0,
    stop: async () => {
      await server.stop(true)
      await new Promise((resolve) => cdn.close(resolve))
    },
  }

  function serveFile(req: Request, repoId: string, file: string): Response {
    fake.downloads.push(`${repoId}/${file}`)
    if (fake.failWith) return new Response("Down", { status: fake.failWith })
    const model = models[repoId]
    if (!model?.files.some((f) => f.name === file)) return new Response("Entry not found", { status: 404 })

    if (model.gated) {
      const auth = req.headers.get("authorization")
      if (auth !== `Bearer ${FAKE_TOKEN}`) return new Response("Invalid credentials", { status: 401 })
      if (model.licenceAccepted === false) return new Response("Access to this model is restricted", { status: 403 })
    }

    // Like the real one: the file comes from a CDN that Hugging Face redirects to.
    const cdnPath = `/${encodeURIComponent(`${repoId}/${file}`)}`
    return new Response(null, { status: 302, headers: { Location: `${cdnUrl}${cdnPath}` } })
  }

  // The CDN speaks raw HTTP so it can send a Content-Length and then cut the connection
  // short, which is what a broken download looks like (Bun.serve can't do either for a stream).
  const cdn = createServer((socket) => {
    socket.on("error", () => {})
    socket.once("data", async (data) => {
      const target = data.toString("latin1").match(/^GET (\S+) /)?.[1] ?? "/"
      const bytes = fakeFileBytes(decodeURIComponent(target.slice(1)).split("/").slice(2).join("/"))
      socket.write(`HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: ${bytes.length}\r\nConnection: close\r\n\r\n`)
      const limit = fake.breakDownloadsAfter
      for (let sent = 0; sent < bytes.length; sent += CHUNK_BYTES) {
        if (fake.chunkDelayMs) await Bun.sleep(fake.chunkDelayMs)
        if (socket.destroyed) return
        if (limit !== null && sent >= limit) {
          socket.destroy()
          return
        }
        socket.write(bytes.subarray(sent, sent + CHUNK_BYTES))
      }
      socket.end()
    })
  })
  cdn.listen(0, "127.0.0.1")
  let cdnUrl = ""

  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const { pathname, searchParams } = new URL(req.url)
      const resolve = pathname.match(/^\/([^/]+\/[^/]+)\/resolve\/main\/(.+)$/)
      if (resolve) {
        const file = resolve[2]!.split("/").map(decodeURIComponent).join("/")
        return serveFile(req, decodeURIComponent(resolve[1]!), file)
      }

      const match = pathname.match(/^\/api\/models\/([^/]+\/[^/]+)$/)
      if (!match) return new Response("Not found", { status: 404 })

      const repoId = decodeURIComponent(match[1]!)
      fake.requests.push(repoId)
      fake.authHeaders.push(req.headers.get("authorization"))
      if (fake.failWith) return new Response("Down", { status: fake.failWith })

      const model = models[repoId]
      // Like the real one: 401, not 404, for an unknown repo asked about without a token.
      if (!model) return Response.json({ error: "Repository not found" }, { status: 401 })

      const blobs = searchParams.get("blobs") === "true"
      return Response.json({
        id: repoId,
        gated: model.gated ?? false,
        siblings: model.files.map((f) => (blobs ? { rfilename: f.name, size: f.size } : { rfilename: f.name })),
      })
    },
  })

  fake.url = server.url.origin
  await new Promise<void>((resolve) => cdn.listening ? resolve() : cdn.once("listening", () => resolve()))
  cdnUrl = `http://127.0.0.1:${(cdn.address() as AddressInfo).port}`
  return fake
}

/**
 * The fake model runner's answer to one prompt: the raw text it returns, or an
 * Error it throws. `index` counts prompts from 0 across the whole Tap.
 */
export type FakeAnswer = (prompt: string, index: number) => string | Error

/** A well-formed answer for one section. */
export function sectionAnswer(summary: string, keyPoints: string[], facts: [string, string][]): string {
  return JSON.stringify({ summary, key_points: keyPoints, facts: facts.map(([label, value]) => ({ label, value })) })
}

/** What the fake model runner was asked to do. */
export interface FakeRunnerLog {
  /** Model files loaded, in order. */
  loads: string[]
  /** How many loaded models were released. */
  disposals: number
  /** The options each load() got, in order. */
  loadOptions: LoadOptions[]
  /** Every prompt, in order. */
  prompts: string[]
  /** The schema each prompt's answer was forced into, in order. */
  schemas: unknown[]
  /** The options each answer() got (without the signal), in order. */
  answerOptions: Omit<AnswerOptions, "signal">[]
  /** Make load() throw this, or null to load normally. */
  failLoad: Error | null
  /** Wait this long in load(), so a test can cancel while the model loads. */
  loadDelayMs: number
  /** Wait this long before each answer, so a test can cancel mid-analysis. Cancelling cuts the wait short. */
  answerDelayMs: number
}

/** Waits `ms`, or rejects with the signal's reason as soon as it's aborted (like the real runner). */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener("abort", () => {
      clearTimeout(timer)
      reject(signal.reason)
    }, { once: true })
  })
}

/** A URL nothing listens on: Hugging Face is down or the machine is offline. */
export async function unreachableUrl(): Promise<string> {
  const server = Bun.serve({ port: 0, fetch: () => new Response() })
  const url = server.url.origin
  await server.stop(true)
  return url
}

export interface TapOptions {
  models?: Record<string, FakeModel>
  device?: DeviceMemory
  /** HF_TOKEN in Tap's config. */
  hfToken?: string
  /** Files already in the models folder, as [repoId, file]. */
  downloaded?: [string, string][]
  /** Point Tap at this Hugging Face URL instead of a fake one. */
  huggingFaceUrl?: string
  /** How the fake model answers. Defaults to one well-formed answer per prompt. */
  answer?: FakeAnswer
  /** Scrapes instead of Chrome. Without it Tap's real scraper runs (fine for refused URLs). */
  scrape?: Scraper
}

export interface Tap {
  /** GET a path on Tap and return the status and parsed JSON body. */
  get(pathAndQuery: string): Promise<{ status: number; body: any }>
  lookup(name: string): Promise<{ status: number; body: any }>
  /** GET /llm/models: the models downloaded before. */
  models(): Promise<{ status: number; body: any }>
  /**
   * Downloads a model the way Tap's server does, into the same models folder.
   * POST /llm/scrape is the real caller.
   */
  download(model: string, file: string, options?: DownloadModelOptions): ReturnType<typeof downloadModel>
  /** DELETE /llm/models with a JSON body (normally { model, file }). */
  deleteModel(body: unknown): Promise<{ status: number; body: any }>
  /** POST a JSON body to a path on Tap and return the status and parsed JSON body. */
  post(path: string, body: unknown, signal?: AbortSignal): Promise<{ status: number; body: any }>
  /** GET /llm/progress. */
  progress(): Promise<any>
  /** POST /llm/cancel. */
  cancel(runId?: string): Promise<{ status: number; body: any }>
  /** Polls /llm/progress until `until` holds for it (or 5 s pass), and returns every distinct progress seen. */
  watch(until: (progress: any) => boolean): Promise<any[]>
  huggingFace: FakeHuggingFace
  runner: FakeRunnerLog
  modelsDir: string
  outputDir: string
  stop(): Promise<void>
}

export async function startTap(options: TapOptions = {}): Promise<Tap> {
  const huggingFace = await startFakeHuggingFace(options.models ?? {})
  const modelsDir = mkdtempSync(path.join(tmpdir(), "tap-models-"))

  for (const [repoId, file] of options.downloaded ?? []) {
    const full = path.join(modelsDir, repoId.replace("/", "__"), file)
    mkdirSync(path.dirname(full), { recursive: true })
    writeFileSync(full, "fake gguf")
  }

  const outputDir = mkdtempSync(path.join(tmpdir(), "tap-output-"))

  const device = options.device ?? devices.gpu(8 * GB)
  const answer = options.answer ?? ((_, i) => sectionAnswer(`Summary ${i + 1}.`, [`Point ${i + 1}`], [[`Fact ${i + 1}`, `${i + 1}`]]))
  const log: FakeRunnerLog = {
    loads: [], loadOptions: [], disposals: 0, prompts: [], schemas: [], answerOptions: [], failLoad: null, loadDelayMs: 0, answerDelayMs: 0,
  }
  const runner: ModelRunner = {
    deviceMemory: async () => device,
    async load(modelPath, loadOptions = {}) {
      if (log.loadDelayMs) await Bun.sleep(log.loadDelayMs)
      if (log.failLoad) throw log.failLoad
      log.loads.push(modelPath)
      log.loadOptions.push(loadOptions)
      return {
        async answer(prompt, schema, { signal, ...answerOptions } = {}) {
          log.prompts.push(prompt)
          log.schemas.push(schema)
          log.answerOptions.push(answerOptions)
          if (log.answerDelayMs) await sleep(log.answerDelayMs, signal)
          const result = answer(prompt, log.prompts.length - 1)
          if (result instanceof Error) throw result
          return result
        },
        async dispose() {
          log.disposals++
        },
      }
    },
  }

  const config = { modelsDir, hfToken: options.hfToken, huggingFaceUrl: options.huggingFaceUrl ?? huggingFace.url }
  const server = startServer({ port: 0, runner, outputDir, scrape: options.scrape, ...config })
  const modelDeps = createModelDeps(config)

  async function get(pathAndQuery: string) {
    const res = await fetch(new URL(pathAndQuery, server.url))
    return { status: res.status, body: await res.json() }
  }

  async function send(method: string, pathname: string, body: unknown, signal?: AbortSignal) {
    const res = await fetch(new URL(pathname, server.url), {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    })
    return { status: res.status, body: await res.json() }
  }

  const post = (pathname: string, body: unknown, signal?: AbortSignal) => send("POST", pathname, body, signal)
  const progress = async () => (await get("/llm/progress")).body

  return {
    get,
    post,
    progress,
    cancel: (runId) => post("/llm/cancel", runId ? { runId } : {}),
    async watch(until) {
      const seen: any[] = []
      const deadline = Date.now() + 5_000
      for (;;) {
        const p = await progress()
        if (JSON.stringify(p) !== JSON.stringify(seen.at(-1))) seen.push(p)
        if (until(p)) return seen
        if (Date.now() > deadline) throw new Error(`Progress never got there; last: ${JSON.stringify(p)}`)
        await Bun.sleep(2)
      }
    },
    lookup: (name) => get(`/llm/model-info?name=${encodeURIComponent(name)}`),
    models: () => get("/llm/models"),
    deleteModel: (body) => send("DELETE", "/llm/models", body),
    download: (model, file, downloadOptions) => downloadModel(model, file, modelDeps, downloadOptions),
    huggingFace,
    runner: log,
    modelsDir,
    outputDir,
    async stop() {
      await server.stop(true)
      await huggingFace.stop()
      rmSync(modelsDir, { recursive: true, force: true })
      rmSync(outputDir, { recursive: true, force: true })
    },
  }
}
