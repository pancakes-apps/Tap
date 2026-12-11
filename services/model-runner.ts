import type { GbnfJsonSchema } from "node-llama-cpp"
import type { DeviceMemory } from "./device"

/**
 * Everything Tap asks of the local model runtime. The real one is
 * services/llama.ts (node-llama-cpp); tests pass a fake.
 */
export interface ModelRunner {
  deviceMemory(): Promise<DeviceMemory>
  /** Loads a GGUF file into memory. The caller must dispose it, whatever happens. */
  load(modelPath: string): Promise<LoadedModel>
}

export interface LoadedModel {
  /**
   * Answers one prompt in a fresh context: nothing from earlier prompts is carried
   * over. The answer is forced into `schema` by a grammar; returns the raw text.
   * An aborted `signal` stops it mid-answer with the signal's reason.
   */
  answer(prompt: string, schema: GbnfJsonSchema, signal?: AbortSignal): Promise<string>
  /** Releases the model from memory. */
  dispose(): Promise<void>
}
