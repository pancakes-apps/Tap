/** Hugging Face couldn't be reached, or answered with a server error. */
export class HuggingFaceUnreachableError extends Error {}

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
