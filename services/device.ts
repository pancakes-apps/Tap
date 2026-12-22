import type { DeviceMemory, Fit } from "../shared/model-lookup"

export type { DeviceMemory, Fit }

/** Memory a loaded model needs on top of its file size (context, buffers). */
export const RUNTIME_OVERHEAD_BYTES = 1.5e9

export function estimateFit(size: number | undefined, device: DeviceMemory): Fit {
  if (device.cannotRunModels) return "too-big"
  if (!size) return "unknown"
  const needed = size + RUNTIME_OVERHEAD_BYTES
  if (device.gpu && needed <= device.vramFree) return "gpu"
  if (needed <= device.ramFree) return "cpu"
  return "too-big"
}
