import type { GbnfJsonSchema } from "node-llama-cpp"
import type { DeviceMemory } from "./device"

/**
 * Everything Tap asks of the local model runtime. The real one is
 * services/llama.ts (node-llama-cpp); tests pass a fake.
 */
export interface ModelRunner {
  deviceMemory(): Promise<DeviceMemory>
  /** Loads a GGUF file into memory. The caller must dispose it, whatever happens. */
  load(modelPath: string, options?: LoadOptions): Promise<LoadedModel>
}

export interface LoadOptions {
  /** Never use the GPU. */
  cpuOnly?: boolean
  /** The context size in tokens; left out, the runtime picks one. */
  contextSize?: number
}

export interface AnswerOptions {
  /** Stops the answer mid-way with the signal's reason. */
  signal?: AbortSignal
  temperature?: number
  /** Longest answer in tokens; left out, the runtime's default. */
  maxTokens?: number
}

export interface LoadedModel {
  /**
   * Answers one prompt in a fresh context: nothing from earlier prompts is carried
   * over. The answer is forced into `schema` by a grammar; returns the raw text.
   * Throws a GrammarError if no grammar can be built for `schema`.
   */
  answer(prompt: string, schema: GbnfJsonSchema, options?: AnswerOptions): Promise<string>
  /** Releases the model from memory. */
  dispose(): Promise<void>
}

/** The runtime couldn't turn an answer's shape into a grammar. No section can be answered then. */
export class GrammarError extends Error {}
