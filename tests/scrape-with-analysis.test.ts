import { afterEach, describe, expect, test } from "bun:test"
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { KEPT_RUNS } from "../services/run-record"
import type { Scraper } from "../server"
import { devices, FAKE_TOKEN, GB, sectionAnswer, startTap, type FakeAnswer, type FakeModel, type Tap } from "./harness"

const REPO = "Qwen/Qwen2.5-0.5B-Instruct-GGUF"
const Q4 = "qwen2.5-0.5b-instruct-q4_k_m.gguf"
const QWEN: FakeModel = { files: [{ name: "README.md", size: 4_000 }, { name: Q4, size: 2 * GB }] }

const GATED = "meta-llama/Llama-3.2-1B-Instruct-GGUF"
const GATED_FILE = "llama-3.2-1b-instruct-q4_k_m.gguf"
const GATED_MODEL: FakeModel = { gated: "manual", files: [{ name: GATED_FILE, size: 1 * GB }] }

const PAGE_URL = "https://example.com/menu"

/** A page of `lines` lines, each naming its own number ("line 0001"). */
function pageOf(lines: number): string {
  return Array.from({ length: lines }, (_, i) => `line ${String(i + 1).padStart(4, "0")}`).join("\n")
}

/** A scraper that serves `markdown` for any URL and records what it was asked. */
function fakeScraper(markdown: string) {
  const calls: unknown[][] = []
  const scrape: Scraper = async (url, settings) => {
    calls.push([url, settings])
    return { site_data_as_html: `<p>${markdown}</p>`, site_data_as_markdown: markdown }
  }
  return { scrape, calls }
}

function analyse(t: Tap, body: Record<string, unknown> = {}) {
  return t.post("/llm/scrape", { url: PAGE_URL, model: REPO, file: Q4, ...body })
}

/** The run records in the output folder, oldest first, each as its parsed lines. */
function records(t: Tap): any[][] {
  return readdirSync(t.outputDir)
    .filter((name) => name.endsWith(".jsonl"))
    .sort()
    .map((name) => readFileSync(path.join(t.outputDir, name), "utf8").trim().split("\n").map((l) => JSON.parse(l)))
}

let tap: Tap | undefined
afterEach(async () => {
  await tap?.stop()
  tap = undefined
})

describe("POST /llm/scrape: the page", () => {
  test("blocked URLs are refused exactly as on /scrape, before any model work", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } }) // Tap's real scraper

    for (const url of ["http://127.0.0.1/", "http://169.254.169.254/latest/meta-data", "file:///etc/passwd", "http://[::1]:3000/"]) {
      const normal = await tap.post("/scrape", { url })
      const withModel = await analyse(tap, { url })

      expect(normal.status).toBe(400)
      expect(withModel).toEqual(normal)
    }
    expect(tap.huggingFace.downloads).toEqual([])
    expect(tap.runner.loads).toEqual([])
  })

  test("bad settings are refused exactly as on /scrape", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper("hi").scrape })
    const settings = { timeoutSeconds: 9999 }

    const normal = await tap.post("/scrape", { url: PAGE_URL, settings })
    const withModel = await analyse(tap, { settings })

    expect(normal.status).toBe(400)
    expect(withModel).toEqual(normal)
  })

  test("the scrape result matches /scrape for the same URL and settings", async () => {
    const scraper = fakeScraper("# Menu\n\nPancakes: €8")
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: scraper.scrape })
    const settings = { javaScript: false, removeTags: ["nav", "footer"], markdown: { headingStyle: "atx" } }

    const normal = await tap.post("/scrape", { url: PAGE_URL, settings })
    const withModel = await analyse(tap, { settings })

    expect(withModel.status).toBe(200)
    expect(scraper.calls[1]).toEqual(scraper.calls[0]!)
    const { analysis_markdown, facts, ...page } = withModel.body
    expect(page).toEqual(normal.body)
    expect(typeof analysis_markdown).toBe("string")
    expect(Array.isArray(facts)).toBe(true)
  })

  test("a page that fails to load gives the same error as /scrape, and no model is loaded", async () => {
    tap = await startTap({
      models: { [REPO]: QWEN },
      scrape: async () => { throw new Error("net::ERR_NAME_NOT_RESOLVED") },
    })

    const normal = await tap.post("/scrape", { url: PAGE_URL })
    const withModel = await analyse(tap)

    expect(normal.status).toBe(502)
    expect(withModel).toEqual(normal)
    expect(tap.runner.loads).toEqual([])
  })
})

describe("POST /llm/scrape: the model", () => {
  test("missing model or file is refused with a plain error", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper("hi").scrape })

    for (const body of [{ model: undefined }, { model: "../etc" }, { file: "" }, { file: 3 }]) {
      const { status, body: res } = await analyse(tap, body)
      expect(status).toBe(400)
      expect(res.error).toEqual(expect.any(String))
    }
    expect(tap.huggingFace.downloads).toEqual([])
  })

  test("downloads the model the first time and reuses it after that", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper("hi").scrape })

    expect((await analyse(tap)).status).toBe(200)
    expect((await analyse(tap)).status).toBe(200)

    expect(tap.huggingFace.downloads).toEqual([`${REPO}/${Q4}`])
    const onDisk = path.join(tap.modelsDir, "Qwen__Qwen2.5-0.5B-Instruct-GGUF", Q4)
    expect(tap.runner.loads).toEqual([onDisk, onDisk])
    expect((await tap.models()).body.models.map((m: any) => m.file)).toEqual([Q4])
  })

  test("a file the repo doesn't list is refused", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper("hi").scrape })

    for (const file of ["../../escape.gguf", "other.gguf"]) {
      const { status, body } = await analyse(tap, { file })
      expect(status).toBe(400)
      expect(body.error).toContain("isn't one of the GGUF files")
    }
    expect(tap.runner.loads).toEqual([])
  })

  test("a gated model uses the token sent with the request; without one, a plain error", async () => {
    tap = await startTap({ models: { [GATED]: GATED_MODEL }, scrape: fakeScraper("hi").scrape })

    const refused = await analyse(tap, { model: GATED, file: GATED_FILE })
    expect(refused.status).toBe(403)
    expect(refused.body.error).toContain("is gated")
    expect(tap.runner.loads).toEqual([])

    const allowed = await analyse(tap, { model: GATED, file: GATED_FILE, token: FAKE_TOKEN })
    expect(allowed.status).toBe(200)
  })

  test("the model is released after a run that finishes", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper(pageOf(400)).scrape })

    expect((await analyse(tap)).status).toBe(200)

    expect(tap.runner.loads.length).toBe(1)
    expect(tap.runner.disposals).toBe(1)
  })

  test("the model is released after a run that fails", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper(pageOf(10)).scrape })
    // The output folder can't be created: a file is in its place.
    rmSync(tap.outputDir, { recursive: true })
    writeFileSync(tap.outputDir, "not a folder")

    const { status, body } = await analyse(tap)

    expect(status).toBe(500)
    expect(body).toEqual({ error: "The model couldn't finish reading that page. Try again." })
    expect(tap.runner.loads.length).toBe(1)
    expect(tap.runner.disposals).toBe(1)
    rmSync(tap.outputDir)
  })

  test("a model that can't be loaded gives a plain error", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper("hi").scrape })
    tap.runner.failLoad = new Error("failed to allocate buffer")

    const { status, body } = await analyse(tap)

    expect(status).toBe(500)
    expect(body.error).toContain("Couldn't load the model")
  })

  test("a machine that can't run models is told so before anything is scraped or downloaded", async () => {
    const scraper = fakeScraper("# Menu")
    tap = await startTap({ models: { [REPO]: QWEN }, device: devices.noRuntime(), scrape: scraper.scrape })

    const { status, body } = await analyse(tap)

    expect(status).toBe(503)
    expect(body.error).toBe("Tap can't run models on this computer. Normal scraping still works; turn LLM Assisted off to use it.")
    expect(scraper.calls).toEqual([])
    expect(tap.huggingFace.downloads).toEqual([])
    expect(tap.runner.loads).toEqual([])
    expect((await tap.progress()).stage).toBe("idle")
  })
})

describe("POST /llm/scrape: the analysis", () => {
  test("a long page is read in 300-line sections, each prompt carrying only the summary before it", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper(pageOf(700)).scrape })

    const { status, body } = await analyse(tap)

    expect(status).toBe(200)
    const prompts = tap.runner.prompts
    expect(prompts.length).toBe(3)
    expect(body.analysis_markdown).toContain("## Section 3 of 3")

    const lineNumbers = (prompt: string) => [...prompt.matchAll(/line (\d{4})/g)].map((m) => Number(m[1]))
    expect(lineNumbers(prompts[0]!)).toEqual(range(1, 300))
    expect(lineNumbers(prompts[1]!)).toEqual(range(301, 600))
    expect(lineNumbers(prompts[2]!)).toEqual(range(601, 700))

    // Default fake answers are "Summary 1.", "Summary 2.", ...
    expect(prompts[0]).not.toContain("Summary")
    expect(prompts[1]).toContain("Summary 1.")
    expect(prompts[2]).toContain("Summary 2.")
    expect(prompts[2]).not.toContain("Summary 1.")
  })

  test("a short page is one section; an empty page asks the model nothing", async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper(pageOf(300)).scrape })
    await analyse(tap)
    expect(tap.runner.prompts.length).toBe(1)
    await tap.stop()

    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper("\n\n  \n").scrape })
    const { status, body } = await analyse(tap)
    expect(status).toBe(200)
    expect(tap.runner.prompts).toEqual([])
    expect(body.facts).toEqual([])
    expect(body.analysis_markdown).toBe("_The page had no text for the model to read._")
    expect(tap.runner.disposals).toBe(1)
  })

  test("repeated key points and facts are dropped; the analysis and facts have the agreed shape", async () => {
    const answers = [
      sectionAnswer("The menu's breakfast part.", ["Pancakes come in stacks of three", "Open from 8am"], [["Pancakes", "€8"], ["Opening time", "8am"]]),
      sectionAnswer("The menu's lunch part.", ["  open FROM 8am ", "Soup changes daily"], [["pancakes", " €8"], ["Soup", "€6"]]),
      sectionAnswer("The footer.", ["Open from 8am"], [["Opening time", "8am"]]),
    ]
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper(pageOf(900)).scrape, answer: (_, i) => answers[i]! })

    const { body } = await analyse(tap)

    expect(body.facts).toEqual([
      { label: "Pancakes", value: "€8" },
      { label: "Opening time", value: "8am" },
      { label: "Soup", value: "€6" },
    ])
    expect(body.analysis_markdown).toBe([
      "## Section 1 of 3\n\nThe menu's breakfast part.\n\n**Key points**\n\n- Pancakes come in stacks of three\n- Open from 8am",
      "## Section 2 of 3\n\nThe menu's lunch part.\n\n**Key points**\n\n- Soup changes daily",
      "## Section 3 of 3\n\nThe footer.\n\n_No new key points in this section._",
    ].join("\n\n---\n\n"))
  })

  test("a summary that repeats the section before is dropped", async () => {
    const answers = [
      sectionAnswer("The breakfast menu.", ["Pancakes"], [["Pancakes", "€8"]]),
      sectionAnswer("  the breakfast  MENU. ", ["Soup"], [["Soup", "€6"]]),
    ]
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper(pageOf(400)).scrape, answer: (_, i) => answers[i]! })

    const { body } = await analyse(tap)

    expect(body.analysis_markdown.split("\n\n---\n\n")[1]).toBe("## Section 2 of 2\n\n**Key points**\n\n- Soup")
  })

  test("the model reads links as their text, and the prompt shows no example answer to copy", async () => {
    const page = "Read [the menu](https://example.com/menu) and ![a stack](/img/stack.png).\n\n[\n\n](vote?id=1)\n\nEnd."
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper(page).scrape })

    await analyse(tap)

    const [prompt] = tap.runner.prompts
    expect(prompt).toContain("Read the menu and a stack.")
    expect(prompt).not.toContain("https://example.com/menu")
    expect(prompt).not.toContain("vote?id=1")
    expect(prompt).not.toContain('"summary":')
  })

  test("a section with an unusable answer becomes a plain note, and the run still finishes", async () => {
    const answers: ReturnType<FakeAnswer>[] = [
      sectionAnswer("First part.", ["A"], [["One", "1"]]),
      "{ not json",
      new Error("context overflow"),
      JSON.stringify({ summary: "  ", key_points: [""], facts: [{ label: "", value: "x" }] }),
      sectionAnswer("Last part.", ["B"], [["Two", "2"]]),
    ]
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper(pageOf(1500)).scrape, answer: (_, i) => answers[i]! })

    const { status, body } = await analyse(tap)

    expect(status).toBe(200)
    const note = "_The model didn't give a usable answer for this section, so it's left out._"
    expect(body.analysis_markdown.split("\n\n---\n\n")).toEqual([
      "## Section 1 of 5\n\nFirst part.\n\n**Key points**\n\n- A",
      `## Section 2 of 5\n\n${note}`,
      `## Section 3 of 5\n\n${note}`,
      `## Section 4 of 5\n\n${note}`,
      "## Section 5 of 5\n\nLast part.\n\n**Key points**\n\n- B",
    ])
    expect(body.facts).toEqual([{ label: "One", value: "1" }, { label: "Two", value: "2" }])
    // The last good summary is carried past the unusable sections.
    expect(tap.runner.prompts[4]).toContain("First part.")
    expect(tap.runner.disposals).toBe(1)
  })
})

describe("POST /llm/scrape: run records", () => {
  test("each section's raw answer is written to the output folder", async () => {
    tap = await startTap({
      models: { [REPO]: QWEN },
      scrape: fakeScraper(pageOf(400)).scrape,
      answer: (_, i) => (i === 0 ? sectionAnswer("S.", ["P"], [["F", "1"]]) : new Error("boom")),
    })

    await analyse(tap)

    const [record] = records(tap)
    expect(record).toEqual([
      { url: PAGE_URL, model: REPO, file: Q4, startedAt: expect.any(String) },
      { section: 1, sections: 2, raw: sectionAnswer("S.", ["P"], [["F", "1"]]) },
      { section: 2, sections: 2, raw: null, error: "boom" },
    ])
  })

  test(`only the ${KEPT_RUNS} most recent runs' records remain`, async () => {
    tap = await startTap({ models: { [REPO]: QWEN }, scrape: fakeScraper(pageOf(5)).scrape })
    writeFileSync(path.join(tap.outputDir, "notes.txt"), "not Tap's")

    for (let run = 1; run <= KEPT_RUNS + 3; run++) {
      expect((await analyse(tap, { url: `${PAGE_URL}?run=${run}` })).status).toBe(200)
    }

    const kept = readdirSync(tap.outputDir).filter((name) => name !== "notes.txt").sort()
    expect(kept.length).toBe(KEPT_RUNS)
    expect(records(tap).map((r) => r[0].url)).toEqual(
      range(4, KEPT_RUNS + 3).map((run) => `${PAGE_URL}?run=${run}`),
    )
    expect(readdirSync(tap.outputDir)).toContain("notes.txt")
  })
})

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i)
}
