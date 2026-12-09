import index from './views/index.html';
import scrapeModule from './services/scrape';
import { UnsafeUrlError } from './services/url';

const server = Bun.serve({
  port: 3000,
  routes: {
    "/": index,
    "/scrape": {
      POST: async (req) =>  {
        const body = await req.json().catch(() => null)
        const url = body?.url

        if (typeof url !== "string" || !url.trim()) {
          return Response.json({ error: "Send a JSON body with a \"url\" string." }, { status: 400 })
        }

        try {
          const siteData = await scrapeModule(url)
          return Response.json(siteData)
        } catch (err) {
          if (err instanceof UnsafeUrlError) {
            return Response.json({ error: err.message }, { status: 400 })
          }

          console.error(`Scrape failed for ${url}:`, err)
          return Response.json({ error: "Couldn't load that page. Check the URL and try again." }, { status: 502 })
        }
      }
    }
  }
})

console.log(`Listening on ${server.url}`)
