export interface ScrapeResult {
  site_data_as_html: string
  site_data_as_markdown: string
}

/** Calls `POST /scrape`. Throws an Error whose message is safe to show the user. */
export async function scrape(url: string): Promise<ScrapeResult> {
  let res: Response
  try {
    res = await fetch("/scrape", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    })
  } catch {
    throw new Error("Couldn't reach the server.")
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || "Something went wrong while scraping.")
  return data
}
