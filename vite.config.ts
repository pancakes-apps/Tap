import { defineConfig } from "vite"
import vue from "@vitejs/plugin-vue"
import tailwindcss from "@tailwindcss/vite"

// The Bun API server's port during `bun run dev` (see scripts/dev.ts).
const apiPort = process.env.API_PORT ?? "3001"

export default defineConfig({
  root: "web",
  publicDir: "../public",
  plugins: [vue(), tailwindcss()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: true,
    // In development the UI runs on Vite; API calls are forwarded to the Bun server.
    proxy: {
      "/scrape": `http://localhost:${apiPort}`,
      "/status": `http://localhost:${apiPort}`,
      "/llm": `http://localhost:${apiPort}`,
    },
  },
})
