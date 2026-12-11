import { appendFileSync, mkdirSync, readdirSync, rmSync } from "node:fs"
import path from "node:path"

/** How many runs' records the output folder keeps. */
export const KEPT_RUNS = 5

const RECORD = /^run-\d{15}\.jsonl$/

let lastStamp = 0

/**
 * The output folder: one JSON Lines file per LLM run, written as the run goes,
 * so the model's raw answers survive a request that times out. The first line
 * says what was run; each line after it is one section's raw answer. Only the
 * KEPT_RUNS most recent records are kept; other files in the folder are left alone.
 */
export function createRunRecords(dir: string) {
  const root = path.resolve(dir)

  return {
    root,
    /** Starts the record of a new run and drops the oldest records past KEPT_RUNS. */
    start(header: Record<string, unknown>) {
      mkdirSync(root, { recursive: true })
      // Names sort by start time, even for two runs started in the same millisecond.
      lastStamp = Math.max(Date.now(), lastStamp + 1)
      const file = path.join(root, `run-${String(lastStamp).padStart(15, "0")}.jsonl`)
      const write = (line: Record<string, unknown>) => appendFileSync(file, `${JSON.stringify(line)}\n`)

      write({ ...header, startedAt: new Date().toISOString() })
      prune(root)
      return { file, write }
    },
  }
}

function prune(root: string) {
  const records = readdirSync(root).filter((name) => RECORD.test(name)).sort()
  for (const name of records.slice(0, -KEPT_RUNS)) {
    rmSync(path.join(root, name), { force: true })
  }
}

export type RunRecords = ReturnType<typeof createRunRecords>
