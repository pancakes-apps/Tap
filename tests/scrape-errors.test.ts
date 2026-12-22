import { afterEach, describe, expect, test } from "bun:test"
import type { Scraper } from "../server"
import { ChromeLaunchError } from "../services/chrome"
import { startTap, type Tap } from "./harness"

const PAGE_URL = "https://example.com/menu"

/** A scraper that fails every time with `error`. */
function failingScraper(error: Error): Scraper {
  return async () => {
    throw error
  }
}

let tap: Tap | undefined

afterEach(async () => {
  await tap?.stop()
  tap = undefined
})

describe("a scrape that fails", () => {
  test("says so when Chrome can't start, instead of blaming the link", async () => {
    tap = await startTap({ scrape: failingScraper(new ChromeLaunchError("Chrome couldn't start.")) })
    const { status, body } = await tap.post("/scrape", { url: PAGE_URL })
    expect(status).toBe(500)
    expect(body.error).toContain("couldn't start its browser")
    expect(body.error).toContain("If Chrome won't start")
  })

  test("asks to check the link when the page itself couldn't be loaded", async () => {
    tap = await startTap({ scrape: failingScraper(new Error("net::ERR_NAME_NOT_RESOLVED")) })
    const { status, body } = await tap.post("/scrape", { url: PAGE_URL })
    expect(status).toBe(502)
    expect(body.error).toBe("Couldn't load that page. Check the URL and try again.")
  })
})
