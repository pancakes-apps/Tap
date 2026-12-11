import { afterEach, describe, expect, test } from "bun:test"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import type { Scraper } from "../server"
import { FILE_BYTES, GB, startTap, type FakeModel, type Tap } from "./harness"

const REPO = "Qwen/Qwen2.5-0.5B-Instruct-GGUF"
const Q4 = "qwen2.5-0.5b-instruct-q4_k_m.gguf"
const Q8 = "qwen2.5-0.5b-instruct-q8_0.gguf"
const QWEN: FakeModel = { files: [{ name: Q4, size: 2 * GB }, { name: Q8, size: 5 * GB }] }

const OTHER = "bartowski/SmolLM2-135M-Instruct-GGUF"
const SMOL = "SmolLM2-135M-Instruct-Q4_K_M.gguf"
const SMOL_MODEL: FakeModel = { files: [{ name: SMOL, size: GB / 10 }] }

let tap: Tap | undefined
afterEach(async () => {
  await tap?.stop()
  tap = undefined
})

function onDisk(t: Tap, repo: string, file: string): string {
  return path.join(t.modelsDir, repo.replace("/", "__"), file)
}

async function downloadedFlag(t: Tap, file: string): Promise<boolean> {
  const { body } = await t.lookup(REPO)
  return body.quants.find((q: any) => q.file === file).downloaded
}

describe("GET /llm/models for the Models card", () => {
  test("lists each file with its repo, quant and size on disk, and the total", async () => {
    tap = await startTap({ models: { [REPO]: QWEN, [OTHER]: SMOL_MODEL } })
    await tap.download(REPO, Q4)
    await Bun.sleep(5)
    await tap.download(OTHER, SMOL)

    const { status, body } = await tap.models()

    expect(status).toBe(200)
    expect(body.models).toEqual([
      { model: OTHER, file: SMOL, quant: "Q4_K_M", size: FILE_BYTES, downloadedAt: expect.any(String) },
      { model: REPO, file: Q4, quant: "Q4_K_M", size: FILE_BYTES, downloadedAt: expect.any(String) },
    ])
    expect(body.totalBytes).toBe(2 * FILE_BYTES)
  })

  test("sizes are read from disk now, not remembered from the download", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    await tap.download(REPO, Q4)
    writeFileSync(onDisk(tap, REPO, Q4), "smaller now")

    const { body } = await tap.models()

    expect(body.models[0].size).toBe("smaller now".length)
    expect(body.totalBytes).toBe("smaller now".length)
  })
})

describe("DELETE /llm/models", () => {
  test("removes the file and its registry entry; the lookup then shows it as not downloaded", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    await tap.download(REPO, Q4)
    await tap.download(REPO, Q8)
    expect(await downloadedFlag(tap, Q4)).toBe(true)

    const { status, body } = await tap.deleteModel({ model: REPO, file: Q4 })

    expect(status).toBe(200)
    expect(body.deleted).toEqual({ model: REPO, file: Q4 })
    expect(body.models.map((m: any) => m.file)).toEqual([Q8])
    expect(body.totalBytes).toBe(FILE_BYTES)
    expect(existsSync(onDisk(tap, REPO, Q4))).toBe(false)
    expect(existsSync(onDisk(tap, REPO, Q8))).toBe(true)
    const registry = JSON.parse(readFileSync(path.join(tap.modelsDir, "registry.json"), "utf8"))
    expect(registry.models.map((m: any) => m.file)).toEqual([Q8])
    expect(await downloadedFlag(tap, Q4)).toBe(false)
    expect((await tap.models()).body.models.map((m: any) => m.file)).toEqual([Q8])
  })

  test("deleting a repo's last file removes its folder too", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    await tap.download(REPO, Q4)

    expect((await tap.deleteModel({ model: REPO, file: Q4 })).status).toBe(200)

    expect(existsSync(path.dirname(onDisk(tap, REPO, Q4)))).toBe(false)
    expect(await tap.models()).toEqual({ status: 200, body: { models: [], totalBytes: 0 } })
  })

  test("the model can be downloaded again afterwards", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    await tap.download(REPO, Q4)
    await tap.deleteModel({ model: REPO, file: Q4 })

    await tap.download(REPO, Q4)

    expect((await tap.models()).body.models.map((m: any) => m.file)).toEqual([Q4])
  })

  test("refuses a file Tap doesn't know, plainly, and touches nothing", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    await tap.download(REPO, Q4)

    const { status, body } = await tap.deleteModel({ model: REPO, file: Q8 })

    expect(status).toBe(404)
    expect(body.error).toBe(`Tap doesn't have ${Q8} of ${REPO}, so there's nothing to delete.`)
    expect(existsSync(onDisk(tap, REPO, Q4))).toBe(true)
  })

  test("refuses a file that is in the folder but was never downloaded through Tap", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, downloaded: [[REPO, Q4]] })

    const { status } = await tap.deleteModel({ model: REPO, file: Q4 })

    expect(status).toBe(404)
    expect(existsSync(onDisk(tap, REPO, Q4))).toBe(true)
  })

  test("a crafted name can't delete anything outside the models folder", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    await tap.download(REPO, Q4)
    const registryPath = path.join(tap.modelsDir, "registry.json")

    for (const [model, file] of [
      [REPO, "../registry.json"],
      [REPO, `../${REPO.replace("/", "__")}/${Q4}`],
      ["..", "registry.json"],
      ["Qwen/..", "registry.json"],
    ]) {
      expect((await tap.deleteModel({ model, file })).status).toBe(404)
    }
    expect(existsSync(registryPath)).toBe(true)
    expect(existsSync(onDisk(tap, REPO, Q4))).toBe(true)
  })

  test("asks for a model and a file", async () => {
    tap = await startTap()

    for (const body of [{}, { model: REPO }, { file: Q4 }, null]) {
      const res = await tap.deleteModel(body)
      expect(res.status).toBe(400)
      expect(res.body.error).toBe("Send a JSON body with the \"model\" and \"file\" to delete.")
    }
  })

  test("refuses the model a run is using, plainly, and deletes it once the run is over", async () => {
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    const scrape: Scraper = async () => {
      await held
      return { site_data_as_html: "<p>hi</p>", site_data_as_markdown: "hi" }
    }
    tap = await startTap({ models: { [REPO]: QWEN }, scrape })
    await tap.download(REPO, Q4)
    await tap.download(REPO, Q8)

    const running = tap.post("/llm/scrape", { url: "https://example.com/menu", model: REPO, file: Q4 })
    await tap.watch((p) => p.stage === "scraping")

    const refused = await tap.deleteModel({ model: REPO, file: Q4 })
    expect(refused.status).toBe(409)
    expect(refused.body.error).toBe(
      "Tap is using this model to read a page right now. Wait for the run to finish or cancel it, then delete the model.",
    )
    expect(existsSync(onDisk(tap, REPO, Q4))).toBe(true)

    // Another size of the same model isn't in use.
    expect((await tap.deleteModel({ model: REPO, file: Q8 })).status).toBe(200)

    release()
    expect((await running).status).toBe(200)
    expect((await tap.deleteModel({ model: REPO, file: Q4 })).status).toBe(200)
  })
})
