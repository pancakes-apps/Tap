import os from "node:os"
import { getLlama, type Llama } from "node-llama-cpp"
import type { ModelRunner } from "./model-runner"

/** The real model runner, backed by node-llama-cpp. Only index.ts imports this. */
export function createLlamaRunner(): ModelRunner {
  let llama: Promise<Llama> | null = null

  return {
    async deviceMemory() {
      try {
        const instance = await (llama ??= getLlama())
        const [vram, ram] = await Promise.all([instance.getVramState(), instance.getRamState()])
        return { gpu: instance.gpu, vramFree: vram.free, ramFree: ram.free }
      } catch (err) {
        // node-llama-cpp couldn't start here: say there's no GPU and fall back to
        // the OS's figure, so the lookup still answers. Try again next time.
        llama = null
        console.error("node-llama-cpp couldn't read this machine's memory:", err)
        return { gpu: false, vramFree: 0, ramFree: os.freemem() }
      }
    },
  }
}
