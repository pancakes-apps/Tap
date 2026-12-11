import { estimateFit, type DeviceMemory, type Fit } from "./device"
import { isRepoId, listGgufQuants, pickMiddleQuant, type HuggingFace } from "./huggingface"
import type { ModelRunner } from "./model-runner"
import type { ModelStore } from "./model-store"

/** The lookup can't answer. The message is safe to show the user; `status` is the HTTP status. */
export class ModelLookupError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

export interface RatedQuant {
  file: string
  quant: string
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

export interface LookupDeps {
  huggingFace: HuggingFace
  runner: ModelRunner
  store: ModelStore
  tokenConfigured: boolean
}

/** Throws HuggingFaceUnreachableError when Hugging Face can't be reached. */
export async function lookupModel(name: string, deps: LookupDeps): Promise<ModelLookup> {
  if (!isRepoId(name)) {
    throw new ModelLookupError(
      "That isn't a Hugging Face model name. Names look like owner/model, for example Qwen/Qwen2.5-0.5B-Instruct-GGUF.",
      400,
    )
  }

  const model = await deps.huggingFace.lookupModel(name)
  if (!model.exists) {
    throw new ModelLookupError(`Couldn't find ${name} on Hugging Face. Check the name and try again.`, 404)
  }

  const gguf = listGgufQuants(model.files)
  if (gguf.length === 0) {
    throw new ModelLookupError(
      `${name} has no GGUF files, and Tap can only run GGUF models. Look for a GGUF version of it on Hugging Face.`,
      422,
    )
  }

  const device = await deps.runner.deviceMemory()
  const quants: RatedQuant[] = gguf.map((q) => ({
    ...q,
    fit: estimateFit(q.size, device),
    downloaded: deps.store.isDownloaded(name, q.file),
  }))

  // The middle-sized quant among those that fit the GPU, else the CPU, else all of them.
  const onGpu = quants.filter((q) => q.fit === "gpu")
  const onCpu = quants.filter((q) => q.fit === "cpu")
  const suggested = pickMiddleQuant(onGpu.length ? onGpu : onCpu.length ? onCpu : quants)

  return {
    exists: true,
    gated: model.gated,
    tokenConfigured: deps.tokenConfigured,
    device,
    quants,
    suggestedQuant: suggested?.file ?? null,
  }
}
