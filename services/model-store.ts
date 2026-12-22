import { existsSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import path from "node:path"
import type { InstalledModel } from "../shared/model-lookup"
import { isRepoId } from "./huggingface"

/** A file segment Hugging Face allows: no separators, not "." or "..". */
const SEGMENT = /^[\w.-]+$/

const REGISTRY = "registry.json"

/**
 * Where downloaded models live: `<dir>/<owner>__<name>/<file in repo>`, plus
 * `<dir>/registry.json`, which records which repo each file came from and when.
 * services/model-download.ts puts files here.
 */
export function createModelStore(dir: string) {
  const root = path.resolve(dir)
  const registryPath = path.join(root, REGISTRY)

  /** The file's path in the store, or null if `repoId` or `file` could point outside it. */
  function pathFor(repoId: string, file: string): string | null {
    if (!isRepoId(repoId)) return null
    const segments = file.split("/")
    if (!segments.every((s) => SEGMENT.test(s) && s !== "." && s !== "..")) return null

    const full = path.join(root, repoId.replace("/", "__"), ...segments)
    return full.startsWith(root + path.sep) ? full : null
  }

  function readRegistry(): InstalledModel[] {
    try {
      const data = JSON.parse(readFileSync(registryPath, "utf8"))
      return Array.isArray(data?.models) ? data.models.filter(isEntry) : []
    } catch {
      return []
    }
  }

  // Written whole to a temp file, then renamed, so a crash never leaves half a registry.
  function writeRegistry(models: InstalledModel[]) {
    const tmp = `${registryPath}.${process.pid}.tmp`
    writeFileSync(tmp, JSON.stringify({ models }, null, 2))
    renameSync(tmp, registryPath)
  }

  return {
    root,
    pathFor,
    isDownloaded(repoId: string, file: string): boolean {
      const full = pathFor(repoId, file)
      return full !== null && existsSync(full)
    },
    /** Records a file that is now complete in the store. */
    register(entry: Omit<InstalledModel, "size" | "downloadedAt">) {
      const full = pathFor(entry.model, entry.file)
      if (!full) throw new Error(`Refused to register ${entry.model}/${entry.file}`)
      const others = readRegistry().filter((m) => !(m.model === entry.model && m.file === entry.file))
      const added: InstalledModel = { ...entry, size: statSync(full).size, downloadedAt: new Date().toISOString() }
      writeRegistry([added, ...others])
      return added
    },
    /** Models downloaded before whose file is still here, newest first, with their size on disk now. */
    list(): InstalledModel[] {
      return readRegistry()
        .flatMap((m) => {
          const size = sizeOnDisk(pathFor(m.model, m.file))
          return size === null ? [] : [{ ...m, size }]
        })
        .sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt))
    },
    /**
     * Deletes a model file the registry knows, its registry entry, and its repo's
     * folder once that is empty. Returns false (and touches nothing) for a file the
     * registry doesn't list, so only files Tap downloaded can ever be deleted.
     */
    remove(repoId: string, file: string): boolean {
      const full = pathFor(repoId, file)
      const models = readRegistry()
      const known = (m: InstalledModel) => m.model === repoId && m.file === file
      if (!full || !models.some(known)) return false

      rmSync(full, { force: true })
      writeRegistry(models.filter((m) => !known(m)))
      // Folders the file sat in, up to the store's root, that are now empty.
      for (let dir = path.dirname(full); dir.startsWith(root + path.sep); dir = path.dirname(dir)) {
        if (!existsSync(dir) || readdirSync(dir).length) break
        rmdirSync(dir)
      }
      return true
    },
  }
}

/** The file's size in bytes, or null if it isn't there. */
function sizeOnDisk(full: string | null): number | null {
  if (!full) return null
  try {
    const stats = statSync(full)
    return stats.isFile() ? stats.size : null
  } catch {
    return null
  }
}

function isEntry(m: any): m is InstalledModel {
  return typeof m?.model === "string" && typeof m.file === "string" && typeof m.quant === "string"
    && typeof m.size === "number" && typeof m.downloadedAt === "string"
}

export type ModelStore = ReturnType<typeof createModelStore>
