import type { DeviceMemory } from "./device"

/**
 * Everything Tap asks of the local model runtime. The real one is
 * services/llama.ts (node-llama-cpp); tests pass a fake.
 */
export interface ModelRunner {
  deviceMemory(): Promise<DeviceMemory>
}
