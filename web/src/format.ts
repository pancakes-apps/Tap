import type { RatedQuant } from "../../shared/model-lookup"

const gb = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

/** A model-sized number of bytes: "1.3 GB", or "640 MB" (never less than 1 MB). */
export function formatBytes(bytes: number): string {
  return bytes >= 1e9 ? `${gb.format(bytes / 1e9)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`
}

/** A model size's name: its quant, or its file name when the file name doesn't say. */
export const quantLabel = (q: Pick<RatedQuant, "quant" | "file">) => (q.quant === "UNKNOWN" ? q.file : q.quant)
