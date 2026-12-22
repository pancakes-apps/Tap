import { open } from "node:fs/promises"

/** Hugging Face couldn't be reached, or answered with a server error. */
export class HuggingFaceUnreachableError extends Error {}

/** Hugging Face refused a download: no token, a token it doesn't accept, or a licence not yet accepted. The message is safe to show. */
export class HuggingFaceAccessError extends Error {}

export interface DownloadOptions {
  /** Used instead of the token from Tap's config, for this download only. */
  token?: string
  signal?: AbortSignal
  /** Called as bytes arrive; `total` is missing when Hugging Face doesn't send a length. */
  onProgress?: (received: number, total: number | undefined) => void
}

export interface HfFile {
  /** Path of the file inside the repo, e.g. "qwen2.5-0.5b-instruct-q4_k_m.gguf". */
  name: string
  /** Bytes; missing when Hugging Face doesn't say. */
  size?: number
}

export type HfModel =
  | { exists: false }
  | { exists: true; gated: boolean; files: HfFile[] }

export interface GgufQuant {
  file: string
  /** Parsed from the file name, e.g. "Q4_K_M"; "UNKNOWN" when the name doesn't say. */
  quant: string
  size?: number
}

export interface HuggingFaceOptions {
  /** Defaults to https://huggingface.co. Tests point it at a fake. */
  baseUrl?: string
  /** Sent with requests, so private repos the token can see resolve too. */
  token?: string
}

/** Repo names look like "owner/name": letters, digits, "-", "_" and ".". */
const REPO_ID = /^[A-Za-z0-9][\w.-]*\/[A-Za-z0-9][\w.-]*$/

export function isRepoId(name: string): boolean {
  return REPO_ID.test(name) && !name.includes("..")
}

const LOOKUP_TIMEOUT_MS = 15_000

export function createHuggingFace({ baseUrl = "https://huggingface.co", token }: HuggingFaceOptions = {}) {
  return {
    /**
     * Downloads `file` from the repo into `dest`, which it creates or overwrites.
     * On any failure `dest` may hold part of the file: the caller removes it.
     * Throws HuggingFaceAccessError, HuggingFaceUnreachableError, or the signal's abort reason.
     */
    async downloadFile(repoId: string, file: string, dest: string, options: DownloadOptions = {}): Promise<number> {
      const auth = options.token || token
      const path = file.split("/").map(encodeURIComponent).join("/")
      let res: Response
      try {
        res = await fetch(`${baseUrl}/${repoId}/resolve/main/${path}`, {
          headers: auth ? { Authorization: `Bearer ${auth}` } : undefined,
          signal: options.signal,
        })
      } catch (err) {
        options.signal?.throwIfAborted()
        throw new HuggingFaceUnreachableError(`Couldn't reach Hugging Face to download ${repoId}/${file}`, { cause: err })
      }

      if (res.status === 401 || res.status === 403) {
        await res.body?.cancel()
        throw new HuggingFaceAccessError(auth
          ? `Hugging Face refused the download of ${repoId}. Check that your token is right and that you've accepted the model's licence on its Hugging Face page.`
          : `${repoId} is gated: accept its licence on Hugging Face and add a token, then try again.`)
      }
      if (!res.ok || !res.body) {
        await res.body?.cancel()
        throw new HuggingFaceUnreachableError(`Hugging Face answered ${res.status} for ${repoId}/${file}`)
      }

      const length = Number(res.headers.get("content-length"))
      const total = Number.isFinite(length) && length > 0 ? length : undefined
      let received = 0
      const reader = res.body.getReader()
      const out = await open(dest, "w")
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          await out.write(value)
          received += value.byteLength
          options.onProgress?.(received, total)
        }
      } catch (err) {
        reader.cancel().catch(() => {})
        options.signal?.throwIfAborted()
        throw new HuggingFaceUnreachableError(`The download of ${repoId}/${file} broke off`, { cause: err })
      } finally {
        await out.close()
      }

      if (total !== undefined && received !== total) {
        throw new HuggingFaceUnreachableError(`The download of ${repoId}/${file} stopped at ${received} of ${total} bytes`)
      }
      return received
    },

    /** Looks a model up. `repoId` must pass isRepoId. */
    async lookupModel(repoId: string): Promise<HfModel> {
      let res: Response
      try {
        res = await fetch(`${baseUrl}/api/models/${repoId}?blobs=true`, {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
        })
      } catch (err) {
        throw new HuggingFaceUnreachableError(`Couldn't reach Hugging Face for ${repoId}`, { cause: err })
      }

      // Hugging Face answers 401 rather than 404 for a repo that doesn't exist
      // when the request has no token, so it can't be told apart from a private one.
      if (res.status === 404 || res.status === 401) return { exists: false }
      if (!res.ok) {
        throw new HuggingFaceUnreachableError(`Hugging Face answered ${res.status} for ${repoId}`)
      }

      const data = (await res.json().catch(() => null)) as {
        gated?: unknown
        siblings?: { rfilename?: unknown; size?: unknown }[]
      } | null
      if (!data) throw new HuggingFaceUnreachableError(`Hugging Face sent an unreadable answer for ${repoId}`)

      const files: HfFile[] = []
      for (const s of Array.isArray(data.siblings) ? data.siblings : []) {
        if (typeof s?.rfilename !== "string") continue
        files.push({ name: s.rfilename, size: typeof s.size === "number" ? s.size : undefined })
      }

      // `gated` is false, "auto" or "manual".
      return { exists: true, gated: Boolean(data.gated), files }
    },
  }
}

export type HuggingFace = ReturnType<typeof createHuggingFace>

const QUANT = /[-_.](IQ\d[A-Z0-9_]*|Q\d[A-Z0-9_]*|BF16|FP16|FP32|F16|F32)\.gguf$/i

/** The repo's GGUF files, each with the quant parsed from its name. */
export function listGgufQuants(files: HfFile[]): GgufQuant[] {
  return files
    .filter((f) => f.name.toLowerCase().endsWith(".gguf"))
    .map((f) => ({
      file: f.name,
      quant: f.name.match(QUANT)?.[1]?.toUpperCase() ?? "UNKNOWN",
      size: f.size,
    }))
}

/** The middle-sized quant (the smaller of the two middles for an even count), or null for none. */
export function pickMiddleQuant<T extends GgufQuant>(quants: T[]): T | null {
  if (quants.length === 0) return null
  const sorted = [...quants].sort((a, b) => (a.size ?? 0) - (b.size ?? 0))
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? null
}
