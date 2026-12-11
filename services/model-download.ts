import { randomUUID } from "node:crypto"
import { mkdirSync, renameSync, rmSync } from "node:fs"
import path from "node:path"
import type { InstalledModel } from "../shared/model-lookup"
import { isRepoId, listGgufQuants, type HuggingFace } from "./huggingface"
import type { ModelStore } from "./model-store"

/** The download was refused before it started. The message is safe to show; `status` is the HTTP status. */
export class ModelDownloadError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

/** The download was cancelled through its signal. */
export class DownloadCancelledError extends Error {
  constructor() {
    super("The download was cancelled.")
  }
}

export interface DownloadProgress {
  model: string
  file: string
  received: number
  /** Missing when Hugging Face doesn't send a length. */
  total?: number
}

export interface DownloadDeps {
  huggingFace: HuggingFace
  store: ModelStore
}

export interface DownloadModelOptions {
  /** Instead of the token in Tap's config, for this download only. */
  token?: string
  signal?: AbortSignal
  onProgress?: (progress: DownloadProgress) => void
}

/**
 * Downloads one GGUF file of a Hugging Face repo into the model store, once:
 * a file already there is returned as it is. The file must be one Hugging Face
 * lists for the repo, so a crafted name can't write outside the models folder.
 * The file goes to a temp name and is renamed into place only when complete;
 * a failed or cancelled download leaves no file and no registry entry.
 *
 * Throws ModelDownloadError, DownloadCancelledError, HuggingFaceAccessError
 * or HuggingFaceUnreachableError.
 */
export async function downloadModel(
  model: string,
  file: string,
  deps: DownloadDeps,
  options: DownloadModelOptions = {},
): Promise<InstalledModel> {
  const { huggingFace, store } = deps
  const { signal } = options
  if (!isRepoId(model)) {
    throw new ModelDownloadError("That isn't a Hugging Face model name. Names look like owner/model.", 400)
  }

  const found = await huggingFace.lookupModel(model)
  if (!found.exists) {
    throw new ModelDownloadError(`Couldn't find ${model} on Hugging Face. Check the name and try again.`, 404)
  }
  const quant = listGgufQuants(found.files).find((q) => q.file === file)
  const dest = quant ? store.pathFor(model, file) : null
  if (!quant || !dest) {
    throw new ModelDownloadError(`${file} isn't one of the GGUF files of ${model}. Look the model up again and pick a size.`, 400)
  }

  const entry = { model, file, quant: quant.quant }
  if (store.isDownloaded(model, file)) return store.register(entry)
  if (signal?.aborted) throw new DownloadCancelledError()

  mkdirSync(path.dirname(dest), { recursive: true })
  const partial = `${dest}.${randomUUID()}.part`
  try {
    await huggingFace.downloadFile(model, file, partial, {
      token: options.token,
      signal,
      onProgress: (received, total) => options.onProgress?.({ model, file, received, total }),
    })
    renameSync(partial, dest)
  } catch (err) {
    rmSync(partial, { force: true })
    if (signal?.aborted) throw new DownloadCancelledError()
    throw err
  }

  try {
    return store.register(entry)
  } catch (err) {
    // A model the registry doesn't know about would look downloaded but never be listed.
    rmSync(dest, { force: true })
    throw err
  }
}
