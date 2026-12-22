import path from 'node:path';
import { sandboxDisabled } from './services/chrome';
import { createLlamaRunner } from './services/llama';
import { startServer } from './server';

const server = startServer({
  port: Number(Bun.env.PORT ?? 3000),
  runner: createLlamaRunner(),
  modelsDir: path.join(import.meta.dir, 'models'),
  outputDir: path.join(import.meta.dir, "output"),
  hfToken: Bun.env.HF_TOKEN?.trim() || undefined,
})

console.log(`Listening on ${server.url}`)
if (sandboxDisabled) {
  console.warn("TAP_NO_SANDBOX is set: Chrome runs without its sandbox, so a page that breaks Chrome could reach this machine's files. Use it only where the sandbox can't start, ideally inside a container.")
}
