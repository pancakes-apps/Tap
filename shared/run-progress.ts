// What GET /llm/progress returns: where the current (or last) LLM run is. The UI's loader reads it.

export type RunStage =
  | "idle"
  | "scraping"
  | "checking-model"
  | "downloading-model"
  | "loading-model"
  | "analysing"
  | "writing-results"
  | "done"
  | "error"
  | "cancelled"

/** Stages after which the run is over. */
export const FINISHED_STAGES: readonly RunStage[] = ["idle", "done", "error", "cancelled"]

export interface RunProgress {
  /** The run this is about; missing while no run has started. */
  runId?: string
  stage: RunStage
  /** A plain line on what's happening, e.g. "Reading section 2 of 5". */
  detail: string
  /** 0 to 100 for the whole run. */
  percent: number
  /** While downloading: bytes so far, the total when Hugging Face sends one, and the file. */
  downloadedBytes?: number
  totalBytes?: number
  file?: string
  /** While analysing: the section being read, from 1, and how many there are. */
  section?: number
  sections?: number
  /** When the stage is error: what went wrong, in plain words. */
  error?: string
}
