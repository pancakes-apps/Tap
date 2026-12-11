import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs"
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
    /** Models downloaded before whose file is still here, newest first. */
    list(): InstalledModel[] {
      return readRegistry()
        .filter((m) => {
          const full = pathFor(m.model, m.file)
          return full !== null && existsSync(full)
        })
        .sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt))
    },
  }
}

function isEntry(m: any): m is InstalledModel {
  return typeof m?.model === "string" && typeof m.file === "string" && typeof m.quant === "string"
    && typeof m.size === "number" && typeof m.downloadedAt === "string"
}

export type ModelStore = ReturnType<typeof createModelStore>
