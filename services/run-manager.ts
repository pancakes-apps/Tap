import { randomUUID } from "node:crypto"
import type { RunProgress, RunStage } from "../shared/run-progress"

/** The run was cancelled through POST /llm/cancel (or its client went away). */
export class RunCancelledError extends Error {
  constructor() {
    super("The run was cancelled.")
  }
}

/** Fixed percents for stages with no real measure; downloading and analysing move between these. */
const STAGE_PERCENT: Record<RunStage, number> = {
  idle: 0,
  scraping: 5,
  "checking-model": 15,
  "downloading-model": 20,
  "loading-model": 60,
  analysing: 65,
  "writing-results": 97,
  done: 100,
  error: 0,
  cancelled: 0,
}
const DOWNLOAD_SPAN: [number, number] = [20, 55]
const ANALYSIS_SPAN: [number, number] = [65, 95]

/** A model file, as the model store knows it: the repo and the file name in it. */
export interface ModelFile {
  model: string
  file: string
}

export interface Run {
  id: string
  /** Aborted when the run is cancelled; pass it to everything the run waits on. */
  signal: AbortSignal
  /** Moves the run to a stage with a fixed percent. */
  stage(stage: Exclude<RunStage, "idle" | "done" | "error" | "cancelled">, detail: string): void
  downloading(file: string, received: number, total: number | undefined): void
  analysing(section: number, sections: number): void
  /** Ends the run. Call exactly one of these, once. */
  done(): void
  failed(message: string): void
  cancelled(): void
}

/**
 * One LLM run at a time. start() hands out a run, or null while another is
 * active; progress() says where the current or last run is; cancel() aborts the
 * active run and waits until it has stopped (and released its model).
 */
export function createRunManager() {
  let progress: RunProgress = { stage: "idle", detail: "", percent: 0 }
  let active: {
    id: string
    controller: AbortController
    ended: Promise<void>
    end: () => void
    uses: ModelFile
  } | null = null

  function set(id: string, next: Omit<RunProgress, "runId">) {
    if (active?.id !== id) return
    progress = { runId: id, ...next }
  }

  function finish(id: string, last: Omit<RunProgress, "runId">) {
    if (active?.id !== id) return
    progress = { runId: id, ...last }
    active.end()
    active = null
  }

  return {
    progress(): RunProgress {
      return progress
    },

    isActive(): boolean {
      return active !== null
    },

    /** Whether the active run uses this model file (from its start, since it may download it). */
    isUsing(model: string, file: string): boolean {
      return active !== null && active.uses.model === model && active.uses.file === file
    },

    /** Starts a run that uses this model file. */
    start(uses: ModelFile): Run | null {
      if (active) return null
      const id = randomUUID()
      const controller = new AbortController()
      let end!: () => void
      const ended = new Promise<void>((resolve) => (end = resolve))
      active = { id, controller, ended, end, uses }
      progress = { runId: id, stage: "scraping", detail: "Reading the page", percent: STAGE_PERCENT.scraping }

      return {
        id,
        signal: controller.signal,
        stage: (stage, detail) => set(id, { stage, detail, percent: STAGE_PERCENT[stage] }),
        downloading(file, received, total) {
          const [from, to] = DOWNLOAD_SPAN
          const share = total ? Math.min(received / total, 1) : 0
          set(id, {
            stage: "downloading-model",
            detail: `Downloading ${file}`,
            percent: Math.round(from + (to - from) * share),
            downloadedBytes: received,
            totalBytes: total,
            file,
          })
        },
        analysing(section, sections) {
          const [from, to] = ANALYSIS_SPAN
          set(id, {
            stage: "analysing",
            detail: `Reading section ${section} of ${sections}`,
            percent: Math.round(from + ((to - from) * (section - 1)) / sections),
            section,
            sections,
          })
        },
        done: () => finish(id, { stage: "done", detail: "Done", percent: STAGE_PERCENT.done }),
        failed: (message) => finish(id, { stage: "error", detail: message, percent: progress.percent, error: message }),
        cancelled: () => finish(id, { stage: "cancelled", detail: "Cancelled", percent: progress.percent }),
      }
    },

    /**
     * Cancels the active run (only that one, if `runId` is given) and waits until it
     * has stopped. Returns false when there was nothing to cancel.
     */
    async cancel(runId?: string): Promise<boolean> {
      if (!active || (runId && runId !== active.id)) return false
      const { controller, ended } = active
      controller.abort(new RunCancelledError())
      await ended
      return true
    },
  }
}

export type RunManager = ReturnType<typeof createRunManager>
