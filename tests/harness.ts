// Starts Tap's real server for a test, with the outside world faked at its boundary:
// a fake Hugging Face (an HTTP server), a fake model runner and fake device memory,
// and a models folder in a temp dir. Tests talk to Tap only through its HTTP routes.

import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import type { DeviceMemory } from "../services/device"
import type { ModelRunner } from "../services/model-runner"
import { startServer } from "../server"

export const GB = 1e9

/** A model as the fake Hugging Face serves it. */
export interface FakeModel {
  gated?: false | "auto" | "manual"
  files: { name: string; size?: number }[]
}

/** The machine the fake runner reports. */
export const devices = {
  gpu: (vramFree: number, ramFree = 16 * GB): DeviceMemory => ({ gpu: "metal", vramFree, ramFree }),
  cpuOnly: (ramFree: number): DeviceMemory => ({ gpu: false, vramFree: 0, ramFree }),
}

export interface FakeHuggingFace {
  url: string
  /** Repo ids the fake has been asked about, in order. */
  requests: string[]
  /** Authorization headers it was sent, in order. */
  authHeaders: (string | null)[]
  /** Make it answer every request with this status (e.g. 503), or null to answer normally. */
  failWith: number | null
  stop(): Promise<void>
}

export function startFakeHuggingFace(models: Record<string, FakeModel>): FakeHuggingFace {
  const fake: FakeHuggingFace = {
    url: "",
    requests: [],
    authHeaders: [],
    failWith: null,
    stop: async () => { await server.stop(true) },
  }

  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const { pathname, searchParams } = new URL(req.url)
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
  return fake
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
}

export interface Tap {
  /** GET a path on Tap and return the status and parsed JSON body. */
  get(pathAndQuery: string): Promise<{ status: number; body: any }>
  lookup(name: string): Promise<{ status: number; body: any }>
  huggingFace: FakeHuggingFace
  modelsDir: string
  stop(): Promise<void>
}

export async function startTap(options: TapOptions = {}): Promise<Tap> {
  const huggingFace = startFakeHuggingFace(options.models ?? {})
  const modelsDir = mkdtempSync(path.join(tmpdir(), "tap-models-"))

  for (const [repoId, file] of options.downloaded ?? []) {
    const full = path.join(modelsDir, repoId.replace("/", "__"), file)
    mkdirSync(path.dirname(full), { recursive: true })
    writeFileSync(full, "fake gguf")
  }

  const device = options.device ?? devices.gpu(8 * GB)
  const runner: ModelRunner = { deviceMemory: async () => device }

  const server = startServer({
    port: 0,
    runner,
    modelsDir,
    hfToken: options.hfToken,
    huggingFaceUrl: options.huggingFaceUrl ?? huggingFace.url,
  })

  async function get(pathAndQuery: string) {
    const res = await fetch(new URL(pathAndQuery, server.url))
    return { status: res.status, body: await res.json() }
  }

  return {
    get,
    lookup: (name) => get(`/llm/model-info?name=${encodeURIComponent(name)}`),
    huggingFace,
    modelsDir,
    async stop() {
      await server.stop(true)
      await huggingFace.stop()
      rmSync(modelsDir, { recursive: true, force: true })
    },
  }
}
