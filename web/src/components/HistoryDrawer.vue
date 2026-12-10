<script setup lang="ts">
import { useTemplateRef, watch } from "vue"
import { storeToRefs } from "pinia"
import Icon from "./Icon.vue"
import { useHistoryStore, HISTORY_LIMIT } from "../stores/history"

// A modal <dialog>: the browser handles Esc, keeps focus inside, and returns it
// to the button that opened it.
const open = defineModel<boolean>("open", { required: true })
const emit = defineEmits<{ scrape: [url: string] }>()

const history = useHistoryStore()
const { links } = storeToRefs(history)

const dialog = useTemplateRef("dialog")
watch(open, (isOpen) => {
  if (isOpen && !dialog.value?.open) dialog.value?.showModal()
  if (!isOpen && dialog.value?.open) dialog.value.close()
})

// a click on the dimmed area outside the panel lands on the dialog itself
function onClick(event: MouseEvent) {
  if (event.target === dialog.value) open.value = false
}

function scrapeAgain(url: string) {
  open.value = false
  emit("scrape", url)
}

function parts(url: string) {
  try {
    const u = new URL(url)
    return { host: u.host, path: u.pathname === "/" ? "" : u.pathname + u.search }
  } catch {
    return { host: url, path: "" }
  }
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" })
const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
]

function when(iso: string) {
  const diff = new Date(iso).getTime() - Date.now()
  for (const [unit, ms] of units) {
    if (Math.abs(diff) >= ms) return relative.format(Math.round(diff / ms), unit)
  }
  return "just now"
}
</script>

<template>
  <dialog ref="dialog" class="drawer" aria-labelledby="history-title" @close="open = false" @click="onClick">
    <div class="flex items-start justify-between gap-3 border-b-2 border-corners px-5 py-4">
      <div>
        <h2 id="history-title" class="card-title flex items-center gap-2">
          <Icon name="history" class="size-5" />
          Recently scraped
        </h2>
        <p class="hint">Up to {{ HISTORY_LIMIT }} of your latest links, saved in this browser. Only the links are kept, not the pages.</p>
      </div>
      <button type="button" class="token-remove size-9 shrink-0" aria-label="Close" @click="open = false">
        <Icon name="x" class="size-5" />
      </button>
    </div>

    <ul v-if="links.length" class="flex-1 divide-y-2 divide-corners overflow-y-auto">
      <li v-for="link in links" :key="link.url" class="flex items-center gap-2 py-2 pr-3 pl-5">
        <div class="min-w-0 flex-1">
          <a
            :href="link.url"
            target="_blank"
            rel="noopener noreferrer"
            class="block truncate rounded hover:underline"
            :title="link.url"
          >
            <span class="font-medium">{{ parts(link.url).host }}</span><span class="text-paragraph/70">{{ parts(link.url).path }}</span>
          </a>
          <time :datetime="link.scrapedAt" class="text-sm text-paragraph/70">{{ when(link.scrapedAt) }}</time>
        </div>
        <button type="button" class="btn-secondary btn-sm shrink-0" :aria-label="`Scrape ${link.url} again`" @click="scrapeAgain(link.url)">
          <Icon name="refresh" />
          <span class="hidden sm:inline">Scrape again</span>
        </button>
        <button type="button" class="token-remove shrink-0" :aria-label="`Forget ${link.url}`" @click="history.remove(link.url)">
          <Icon name="x" class="size-4" />
        </button>
      </li>
    </ul>

    <div v-else class="grid flex-1 place-content-center gap-2 px-8 text-center">
      <span class="mx-auto grid size-12 place-items-center rounded-full bg-accent/25">
        <Icon name="history" class="size-6" />
      </span>
      <p class="font-semibold">No scraped links yet</p>
      <p class="hint">Scrape a page and its link shows up here, so you can scrape it again later.</p>
    </div>

    <div v-if="links.length" class="border-t-2 border-corners px-5 py-4">
      <button type="button" class="btn-secondary btn-sm" @click="history.clear()">
        <Icon name="trash" />
        Clear all
      </button>
    </div>
  </dialog>
</template>
