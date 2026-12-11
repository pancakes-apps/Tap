import { existsSync } from "node:fs"
import path from "node:path"
import { isRepoId } from "./huggingface"

/** A file segment Hugging Face allows: no separators, not "." or "..". */
const SEGMENT = /^[\w.-]+$/

/**
 * Where downloaded models live: `<dir>/<owner>__<name>/<file in repo>`.
 * This side only reads; downloading comes with ticket 03.
 */
export function createModelStore(dir: string) {
  const root = path.resolve(dir)

  /** The file's path in the store, or null if `repoId` or `file` could point outside it. */
  function pathFor(repoId: string, file: string): string | null {
    if (!isRepoId(repoId)) return null
    const segments = file.split("/")
    if (!segments.every((s) => SEGMENT.test(s) && s !== "." && s !== "..")) return null

    const full = path.join(root, repoId.replace("/", "__"), ...segments)
    return full.startsWith(root + path.sep) ? full : null
  }

  return {
    pathFor,
    isDownloaded(repoId: string, file: string): boolean {
      const full = pathFor(repoId, file)
      return full !== null && existsSync(full)
    },
  }
}

export type ModelStore = ReturnType<typeof createModelStore>
