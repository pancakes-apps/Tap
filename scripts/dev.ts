// `bun run dev`: runs the Bun API server (restarting on changes) and the Vite dev
// server for the UI together. Open the Vite URL; it forwards API calls to Bun.
// Ctrl+C stops both, and if either one exits, the other is stopped too.

const API_PORT = process.env.API_PORT ?? "3001"
const env = { ...process.env, API_PORT }

const processes = [
  Bun.spawn(["bun", "--watch", "index.ts"], {
    env: { ...env, PORT: API_PORT },
    stdout: "inherit",
    stderr: "inherit",
  }),
  Bun.spawn(["bun", "--bun", "vite"], {
    env,
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  }),
]

let stopping = false
function stopAll(code = 0) {
  if (stopping) return
  stopping = true
  for (const child of processes) child.kill()
  process.exit(code)
}

process.on("SIGINT", () => stopAll())
process.on("SIGTERM", () => stopAll())

const firstExit = await Promise.race(processes.map((child) => child.exited))
stopAll(firstExit)
