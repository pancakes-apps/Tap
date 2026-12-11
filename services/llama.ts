import os from "node:os"
import { getLlama, LlamaChatSession, type GbnfJsonSchema, type Llama, type LlamaGrammar } from "node-llama-cpp"
import { GrammarError, type ModelRunner } from "./model-runner"

/** The real model runner, backed by node-llama-cpp. Only index.ts imports this. */
export function createLlamaRunner(): ModelRunner {
  let llama: Promise<Llama> | null = null
  const getInstance = () => (llama ??= getLlama().catch((err) => {
    // Try again next time rather than keep the failure.
    llama = null
    throw err
  }))

  return {
    async deviceMemory() {
      try {
        const instance = await getInstance()
        const [vram, ram] = await Promise.all([instance.getVramState(), instance.getRamState()])
        return { gpu: instance.gpu, vramFree: vram.free, ramFree: ram.free }
      } catch (err) {
        // node-llama-cpp couldn't start here, so no model can run: say so, and
        // give the OS's figure, so the lookup still answers.
        console.error("node-llama-cpp couldn't start on this machine, so it can't run models:", err)
        return { gpu: false, vramFree: 0, ramFree: os.freemem(), cannotRunModels: true }
      }
    },

    async load(modelPath, options = {}) {
      const instance = await getInstance()
      const model = await instance.loadModel({ modelPath, gpuLayers: options.cpuOnly ? 0 : undefined })
      let context
      try {
        context = await model.createContext({ contextSize: options.contextSize })
      } catch (err) {
        await model.dispose()
        throw err
      }
      const sequence = context.getSequence()
      const grammars = new Map<GbnfJsonSchema, Promise<LlamaGrammar>>()

      return {
        async answer(prompt, schema, { signal, temperature, maxTokens } = {}) {
          let grammar = grammars.get(schema)
          if (!grammar) {
            grammar = Promise.resolve()
              .then(() => instance.createGrammarForJsonSchema<GbnfJsonSchema>(schema))
              .catch((err) => { throw new GrammarError(err instanceof Error ? err.message : String(err), { cause: err }) })
            grammars.set(schema, grammar)
          }
          const ready = await grammar

          // A fresh chat on a cleared sequence: nothing from the last prompt is carried over.
          await sequence.clearHistory()
          const session = new LlamaChatSession({ contextSequence: sequence, autoDisposeSequence: false })
          try {
            return await session.prompt(prompt, { grammar: ready, signal, temperature, maxTokens })
          } finally {
            session.dispose({ disposeSequence: false })
          }
        },
        async dispose() {
          await context.dispose()
          await model.dispose()
        },
      }
    },
  }
}
