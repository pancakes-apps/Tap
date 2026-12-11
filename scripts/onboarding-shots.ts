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
 * pixels and kept inside the viewport.
 */
async function around(page: Page, selector: string, pad: number, maxHeight = Infinity, up = 0) {
  const box = await page.$eval(selector, (el, up) => {
    let target: Element = el
    for (let i = 0; i < up && target.parentElement; i++) target = target.parentElement
    const r = target.getBoundingClientRect()
    return { x: r.x, y: r.y, width: r.width, height: r.height }
  }, up)
  const view = page.viewport()!
  const x = Math.max(0, box.x - pad)
  const y = Math.max(0, box.y - pad)
  return {
    x,
    y,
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
  await page.waitForFunction(() => document.querySelector("main h2")?.textContent?.includes("Scraper settings"))
  await pause(800)
  await shot(page, "settings.jpg", await around(page, "main section", 16, 560))

  // history
  await page.click("header button[aria-haspopup=dialog]")
  await pause(800)
  await shot(page, "history.jpg", await around(page, "dialog.drawer", 0, 360))

  // LLM Assisted: the panel under the link field, with the example model looked up (asks Hugging Face)
  await page.goto(BASE, { waitUntil: "networkidle0" })
  await pause(1500)
  await page.click("button[aria-haspopup=dialog][aria-pressed]")
  await page.waitForSelector("#model-name")
  await page.click("#model-hint .chip")
  await page.waitForSelector("input[name=quant]", { timeout: 30_000 })
  await pause(600)
  await shot(page, "llm.jpg", await around(page, ".float-card", 16, 560))
} finally {
  await browser.close()
}
