// What GET /llm/model-info answers. The server builds it (services/model-lookup.ts);
// the UI shows it (web/src/components/ModelPicker.vue).

/** What this machine has free for running a model. */
export interface DeviceMemory {
  /** The GPU backend node-llama-cpp uses ("metal", "cuda", "vulkan"), or false for none. */
  gpu: string | false
  /** Bytes. */
  vramFree: number
  /** Bytes. */
  ramFree: number
  /** Set when node-llama-cpp couldn't start on this machine, so no model can run here. */
  cannotRunModels?: true
}

/** Where a model file can run: on the GPU, on the CPU only (slower), on neither, or unknown (no size). */
export type Fit = "gpu" | "cpu" | "too-big" | "unknown"

/** One size (quant) of a model. */
export interface RatedQuant {
  /** File name in the repo; this is what identifies the size. */
  file: string
  /** e.g. "Q4_K_M"; "UNKNOWN" when the file name doesn't say. */
  quant: string
  /** Bytes; missing when Hugging Face doesn't say. */
  size?: number
  fit: Fit
  downloaded: boolean
}

export interface ModelLookup {
  exists: true
  gated: boolean
  /** Whether Tap's config holds a Hugging Face token (HF_TOKEN). */
  tokenConfigured: boolean
  device: DeviceMemory
  quants: RatedQuant[]
  /** File name of the suggested quant, or null if there are none. */
  suggestedQuant: string | null
}

/** A model to try, for hints and examples. */
export const EXAMPLE_MODEL = "Qwen/Qwen2.5-0.5B-Instruct-GGUF"

/** A model's name without its owner and the usual suffixes, for buttons: "Qwen/Qwen2.5-0.5B-Instruct-GGUF" -> "Qwen2.5 0.5B". */
export function shortModelName(model: string): string {
  const repo = model.split("/").pop() ?? model
  const short = repo.replace(/[-_.](gguf|instruct|chat|it)\b/gi, "").replace(/[-_]+/g, " ").trim()
  return short || repo
}

/** A model file downloaded before, as GET /llm/models lists it. */
export interface InstalledModel {
  /** The repo, e.g. "Qwen/Qwen2.5-0.5B-Instruct-GGUF". */
  model: string
  /** File name in the repo. */
  file: string
  /** e.g. "Q4_K_M"; "UNKNOWN" when the file name doesn't say. */
  quant: string
  /** Bytes on disk. */
  size: number
  /** ISO time it finished downloading. */
  downloadedAt: string
}
