/** What this machine has free for running a model. */
export interface DeviceMemory {
  /** The GPU backend node-llama-cpp uses ("metal", "cuda", "vulkan"), or false for none. */
  gpu: string | false
  /** Bytes. */
  vramFree: number
  /** Bytes. */
  ramFree: number
}

/** Where a model file can run: on the GPU, on the CPU only (slower), on neither, or unknown (no size). */
export type Fit = "gpu" | "cpu" | "too-big" | "unknown"

/** Memory a loaded model needs on top of its file size (context, buffers). */
export const RUNTIME_OVERHEAD_BYTES = 1.5e9

export function estimateFit(size: number | undefined, device: DeviceMemory): Fit {
  if (!size) return "unknown"
  const needed = size + RUNTIME_OVERHEAD_BYTES
  if (device.gpu && needed <= device.vramFree) return "gpu"
  if (needed <= device.ramFree) return "cpu"
  return "too-big"
}
