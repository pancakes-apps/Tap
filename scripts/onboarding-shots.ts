// Takes the screenshots the onboarding tour shows (public/onboarding/*.jpg).
// Run `bun run dev` first, then `bun run shots`. Re-run it when the UI changes.
// It scrapes one real page (Wikipedia: Pancake), so it needs the internet.

import path from "node:path"
import { mkdir } from "node:fs/promises"
import puppeteer, { type Page } from "puppeteer"

const BASE = process.env.SHOTS_URL ?? "http://localhost:5173"
const OUT = path.join(import.meta.dir, "../public/onboarding")
const SCRAPE_URL = "https://en.wikipedia.org/wiki/Pancake"

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function shot(page: Page, file: string, clip?: { x: number; y: number; width: number; height: number }) {
  await page.screenshot({ path: path.join(OUT, file), type: "jpeg", quality: 82, clip, captureBeyondViewport: false })
  console.log(`saved ${file}`)
}

/**
 * The box around `selector` (or its parent, `up` levels higher), grown by `pad`
 * pixels and kept inside the viewport. In page coordinates, which is what
 * `screenshot({ clip })` takes, so it's right however far the page is scrolled.
 */
async function around(page: Page, selector: string, pad: number, maxHeight = Infinity, up = 0) {
  const box = await page.$eval(selector, (el, up) => {
    let target: Element = el
    for (let i = 0; i < up && target.parentElement; i++) target = target.parentElement
    const r = target.getBoundingClientRect()
    return { x: r.x, y: r.y, width: r.width, height: r.height, scrollX, scrollY }
  }, up)
  const view = page.viewport()!
  const x = Math.max(0, box.x - pad)
  const y = Math.max(0, box.y - pad)
  return {
    x: x + box.scrollX,
    y: y + box.scrollY,
    width: Math.min(view.width - x, box.width + pad * 2),
    height: Math.min(view.height - y, box.height + pad * 2, maxHeight),
  }
}

await mkdir(OUT, { recursive: true })
const browser = await puppeteer.launch({ headless: true })
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1.5 })

  // skip the tour itself, and give History something to show
  await page.evaluateOnNewDocument(() => {
    const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
    localStorage.setItem("tap:onboarding", JSON.stringify({ seenAt: ago(0) }))
    localStorage.setItem("tap:history", JSON.stringify({
      links: [
        { url: "https://news.ycombinator.com", scrapedAt: ago(2 * 60_000) },
        { url: "https://vuejs.org/guide/introduction.html", scrapedAt: ago(3 * 3_600_000) },
        { url: "https://example.com", scrapedAt: ago(2 * 86_400_000) },
      ],
    }))
  })

  await page.goto(BASE, { waitUntil: "networkidle0" })
  await pause(3500) // let the stack build itself and the drips pour
  await shot(page, "home.jpg")

  // the band's left column: heading, the form with a link typed in, the examples
  await page.type("#link", SCRAPE_URL)
  await pause(300)
  await shot(page, "scrape.jpg", await around(page, "form", 28, Infinity, 1))

  // a result
  await page.click("form button[type=submit]")
  await page.waitForSelector(".code-view", { timeout: 90_000 })
  await pause(800)
  await shot(page, "result.jpg", await around(page, "main section", 16, 560))

  // settings
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.click("header button[aria-pressed]")
  await page.waitForFunction(() => document.querySelector("main h2")?.textContent?.includes("Settings"))
  await pause(800)
  await shot(page, "settings.jpg", await around(page, "main section", 16, 560))

  // history
  await page.click("header button[aria-haspopup=dialog]")
  await pause(800)
  await shot(page, "history.jpg", await around(page, "dialog.drawer", 0, 360))

  // LLM Assisted: the panel under the link field, with the example model looked up (asks Hugging Face).
  // Shown as a new user sees it: no models downloaded yet, whatever this machine has.
  await page.setRequestInterception(true)
  page.on("request", async (req) => {
    const url = new URL(req.url())
    if (url.pathname === "/llm/models" && req.method() === "GET") {
      return req.respond({ contentType: "application/json", body: JSON.stringify({ models: [], totalBytes: 0 }) })
    }
    if (url.pathname === "/llm/model-info") {
      const found = await (await fetch(url)).json()
      for (const q of found.quants ?? []) q.downloaded = false
      return req.respond({ contentType: "application/json", body: JSON.stringify(found) })
    }
    return req.continue()
  })
  await page.goto(BASE, { waitUntil: "networkidle0" })
  await pause(1500)
  await page.click("button[aria-haspopup=dialog][aria-pressed]")
  await page.waitForSelector("#model-name")
  await page.click("#model-hint .chip")
  await page.waitForSelector("input[name=quant]", { timeout: 30_000 })
  // the panel hangs low under the band: bring it into the window first
  await page.$eval(".float-card", (el) => el.scrollIntoView({ block: "start" }))
  await page.evaluate(() => window.scrollBy(0, -16))
  await pause(600)
  await shot(page, "llm.jpg", await around(page, ".float-card", 16, 440))

  // Your fields: Settings, LLM Assisted, with a few fields set up
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("tap:settings") ?? "{}")
    saved.llmSettings = {
      fields: [
        { key: "price", description: "The price of one stack, in euros", type: "number" },
        { key: "opening_hours", description: "When the café is open", type: "text" },
        { key: "vegan", description: "Whether there's a vegan option", type: "yes-no" },
        { key: "toppings", description: "Each topping on the menu", type: "list" },
      ],
    }
    localStorage.setItem("tap:settings", JSON.stringify(saved))
  })
  await page.goto(BASE, { waitUntil: "networkidle0" })
  await page.click("header button[aria-pressed]")
  await page.waitForSelector("#part-llm")
  await page.click("#part-llm")
  await page.$eval("section[aria-labelledby=fields-title]", (el) => el.scrollIntoView({ block: "start" }))
  await page.evaluate(() => window.scrollBy(0, -16))
  await pause(800)
  await shot(page, "fields.jpg", await around(page, "section[aria-labelledby=fields-title]", 16, 560))
} finally {
  await browser.close()
}
