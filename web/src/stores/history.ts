import { defineStore } from "pinia"
import { ref } from "vue"

export interface ScrapedLink {
  url: string
  /** When it was last scraped, as an ISO date. */
  scrapedAt: string
}

/** How many links to keep. Only the links are saved, never the scraped pages. */
export const HISTORY_LIMIT = 20

/** Links this browser has scraped, newest first, saved in local storage. */
export const useHistoryStore = defineStore(
  "history",
  () => {
    const links = ref<ScrapedLink[]>([])

    /** Records a scraped link, moving it to the top if it's already there. */
    function add(url: string) {
      links.value = [
        { url, scrapedAt: new Date().toISOString() },
        ...links.value.filter((l) => l.url !== url),
      ].slice(0, HISTORY_LIMIT)
    }

    function remove(url: string) {
      links.value = links.value.filter((l) => l.url !== url)
    }

    function clear() {
      links.value = []
    }

    return { links, add, remove, clear }
  },
  {
    persist: {
      key: "tap:history",
      afterHydrate({ store }) {
        // drop anything that isn't a link we saved
        const saved: unknown = store.links
        store.links = Array.isArray(saved)
          ? saved
              .filter((l): l is ScrapedLink => typeof l?.url === "string" && typeof l?.scrapedAt === "string")
              // only web links: they end up in an href
              .filter((l) => /^https?:\/\//i.test(l.url))
              .slice(0, HISTORY_LIMIT)
          : []
      },
    },
  },
)
