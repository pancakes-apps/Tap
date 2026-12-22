import { afterEach, describe, expect, test } from "bun:test"
import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import type { Scraper } from "../server"
import { FILE_BYTES, GB, startTap, type FakeModel, type Tap } from "./harness"

const REPO = "Qwen/Qwen2.5-0.5B-Instruct-GGUF"
const Q4 = "qwen2.5-0.5b-instruct-q4_k_m.gguf"
const QWEN: FakeModel = { files: [{ name: Q4, size: 2 * GB }] }
const PAGE_URL = "https://example.com/menu"

const STAGES = ["scraping", "checking-model", "downloading-model", "loading-model", "analysing", "writing-results", "done"]

/** A page of `lines` lines. */
function pageOf(lines: number): string {
  return Array.from({ length: lines }, (_, i) => `line ${i + 1}`).join("\n")
}

/** A scraper that takes `delayMs` and serves `markdown` for any URL. */
function slowScraper(markdown: string, delayMs = 0): Scraper {
  return async () => {
    await Bun.sleep(delayMs)
    return { site_data_as_html: `<p>${markdown}</p>`, site_data_as_markdown: markdown }
  }
}

function analyse(t: Tap, signal?: AbortSignal) {
  return t.post("/llm/scrape", { url: PAGE_URL, model: REPO, file: Q4 }, signal)
}

/** The stages in `seen`, each once, in the order they first showed up. */
function stagesOf(seen: any[]): string[] {
  return [...new Set(seen.map((p) => p.stage))]
}

/** Files left in the model's folder, partial ones included. */
function modelFiles(t: Tap): string[] {
  const dir = path.join(t.modelsDir, REPO.replace("/", "__"))
  return existsSync(dir) ? readdirSync(dir) : []
}

let tap: Tap | undefined
afterEach(async () => {
  await tap?.stop()
  tap = undefined
})

describe("GET /llm/progress", () => {
  test("is idle before any run", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    expect(await tap.progress()).toEqual({ stage: "idle", detail: "", percent: 0 })
  })

  test("moves through the stages in order, with real numbers while downloading and analysing", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: slowScraper(pageOf(900), 30) })
    tap.huggingFace.chunkDelayMs = 5
    tap.runner.loadDelayMs = 30
    tap.runner.answerDelayMs = 30

    const running = analyse(tap)
    const seen = await tap.watch((p) => p.stage === "done")
    expect((await running).status).toBe(200)

    // Every stage it showed is in the agreed order; the slow ones always show.
    const stages = stagesOf(seen).filter((s) => s !== "idle")
    expect(stages).toEqual(STAGES.filter((s) => stages.includes(s)))
    for (const stage of ["scraping", "checking-model", "downloading-model", "loading-model", "analysing", "done"]) {
      expect(stages).toContain(stage)
    }

    const percents = seen.filter((p) => p.stage !== "idle").map((p) => p.percent)
    expect(percents).toEqual([...percents].sort((a, b) => a - b))
    expect(seen.at(-1)).toMatchObject({ stage: "done", percent: 100, runId: expect.any(String) })

    const downloads = seen.filter((p) => p.stage === "downloading-model")
    expect(downloads.length).toBeGreaterThan(2)
    for (const p of downloads) {
      expect(p).toMatchObject({ file: Q4, totalBytes: FILE_BYTES, detail: `Downloading ${Q4}` })
    }
    const bytes = downloads.map((p) => p.downloadedBytes)
    expect(bytes).toEqual([...bytes].sort((a, b) => a - b))
    expect(bytes.at(-1)).toBeLessThanOrEqual(FILE_BYTES)
    expect(new Set(bytes).size).toBe(bytes.length)

    const sections = seen.filter((p) => p.stage === "analysing")
    expect(sections.map((p) => [p.section, p.sections])).toEqual([[1, 3], [2, 3], [3, 3]])
    expect(sections[1].detail).toBe("Reading section 2 of 3")
  })

  test("a run that fails reports error with a plain message and releases the model", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: slowScraper(pageOf(10)) })
    // The output folder can't be created: a file is in its place.
    rmSync(tap.outputDir, { recursive: true })
    writeFileSync(tap.outputDir, "not a folder")

    const { status, body } = await analyse(tap)

    expect(status).toBe(500)
    expect(await tap.progress()).toMatchObject({ stage: "error", error: body.error, detail: body.error })
    expect(tap.runner.disposals).toBe(1)
    rmSync(tap.outputDir)
  })

  test("a download that breaks off reports error with the same message", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: slowScraper("hi") })
    tap.huggingFace.breakDownloadsAfter = 8 * 1024

    const { status, body } = await analyse(tap)

    expect(status).toBe(502)
    expect(await tap.progress()).toMatchObject({ stage: "error", error: body.error })
    expect(modelFiles(tap)).toEqual([])
  })
})

describe("one run at a time", () => {
  test("a second run during an active one is refused plainly; one after it finishes is accepted", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: slowScraper("hi", 100) })

    const first = analyse(tap)
    await tap.watch((p) => p.stage === "scraping")
    const second = await analyse(tap)
    expect(second.status).toBe(409)
    expect(second.body.error).toBe("Tap is already reading a page with a model. Wait for it to finish or cancel it, then try again.")

    // Normal scraping isn't held up by a run.
    expect((await tap.post("/scrape", { url: PAGE_URL })).status).toBe(200)

    expect((await first).status).toBe(200)
    expect((await analyse(tap)).status).toBe(200)
  })

  test("a bad request is refused without starting a run", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: slowScraper("hi") })
    expect((await tap.post("/llm/scrape", { url: PAGE_URL })).status).toBe(400)
    expect(await tap.progress()).toEqual({ stage: "idle", detail: "", percent: 0 })
  })
})

describe("POST /llm/cancel", () => {
  test("with no run going, there's nothing to cancel", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    expect(await tap.cancel()).toEqual({ status: 200, body: { cancelled: false } })
  })

  test("while scraping: nothing is downloaded or loaded", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: slowScraper("hi", 300) })

    const running = analyse(tap)
    await tap.watch((p) => p.stage === "scraping")
    expect((await tap.cancel()).body).toEqual({ cancelled: true })

    expect(await running).toEqual({ status: 409, body: { error: "You cancelled the run.", cancelled: true } })
    expect(await tap.progress()).toMatchObject({ stage: "cancelled" })
    expect(tap.huggingFace.downloads).toEqual([])
    expect(tap.runner.loads).toEqual([])
  })

  test("mid-download: no partial model is left, and a new run is accepted", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: slowScraper("hi") })
    tap.huggingFace.chunkDelayMs = 20

    const running = analyse(tap)
    await tap.watch((p) => p.stage === "downloading-model" && p.downloadedBytes > 0)
    expect((await tap.cancel()).body).toEqual({ cancelled: true })

    expect((await running).status).toBe(409)
    expect(await tap.progress()).toMatchObject({ stage: "cancelled" })
    expect(modelFiles(tap)).toEqual([])
    expect((await tap.models()).body.models).toEqual([])
    expect(tap.runner.loads).toEqual([])

    tap.huggingFace.chunkDelayMs = 0
    expect((await analyse(tap)).status).toBe(200)
    expect(modelFiles(tap)).toEqual([Q4])
  })

  test("while loading: the model is released once it has loaded", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: slowScraper("hi"), downloaded: [[REPO, Q4]] })
    tap.runner.loadDelayMs = 150

    const running = analyse(tap)
    await tap.watch((p) => p.stage === "loading-model")
    expect((await tap.cancel()).body).toEqual({ cancelled: true })

    // Cancel answers only after the run has stopped and let go of the model.
    expect(tap.runner.loads.length).toBe(1)
    expect(tap.runner.disposals).toBe(1)
    expect(tap.runner.prompts).toEqual([])
    expect((await running).status).toBe(409)
  })

  test("mid-analysis: stops before the next section and releases the model", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: slowScraper(pageOf(1500)), downloaded: [[REPO, Q4]] })
    tap.runner.answerDelayMs = 100

    const running = analyse(tap)
    await tap.watch((p) => p.stage === "analysing" && p.section === 2)
    expect((await tap.cancel()).body).toEqual({ cancelled: true })

    expect(tap.runner.prompts.length).toBe(2)
    expect(tap.runner.disposals).toBe(1)
    const after = await tap.progress()
    expect(after.stage).toBe("cancelled")
    expect(after.section).toBeUndefined()
    expect((await running).status).toBe(409)
  })

  test("only the run named by runId is cancelled", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: slowScraper("hi", 100) })

    const running = analyse(tap)
    const { runId } = (await tap.watch((p) => p.stage === "scraping")).at(-1)
    expect((await tap.cancel("some-other-run")).body).toEqual({ cancelled: false })
    expect((await tap.cancel(runId)).body).toEqual({ cancelled: true })
    expect((await running).status).toBe(409)
  })

  test("a client that goes away cancels its run", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: slowScraper(pageOf(1500)), downloaded: [[REPO, Q4]] })
    tap.runner.answerDelayMs = 100

    const client = new AbortController()
    const running = analyse(tap, client.signal).catch(() => "aborted")
    await tap.watch((p) => p.stage === "analysing")
    client.abort()

    expect(await running).toBe("aborted")
    await tap.watch((p) => p.stage === "cancelled")
    expect(tap.runner.disposals).toBe(1)
  })
})
