<script setup lang="ts">
import { ref, useTemplateRef, watch } from "vue"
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
const showInfo = ref(false)
watch(open, async (isOpen) => {
  const el = dialog.value
  if (!el) return
  if (isOpen) {
    delete el.dataset.closing
    if (!el.open) el.showModal()
  } else if (el.open && !el.dataset.closing) {
    // play the exit (data-closing) first, then close; not every browser can
    // animate a <dialog> that is already closing
    el.dataset.closing = ""
    await exitFinished(el)
    if (open.value) return // reopened while leaving
    el.close()
    delete el.dataset.closing
  }
})

function exitFinished(el: HTMLElement) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 500)
    el.addEventListener("animationend", function onEnd(event) {
      if (event.target !== el || event.pseudoElement) return
      el.removeEventListener("animationend", onEnd)
      clearTimeout(timer)
      resolve()
    })
  })
}

// Esc: leave the same way as the close button
function onCancel(event: Event) {
  event.preventDefault()
  open.value = false
}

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
  <dialog ref="dialog" class="drawer" aria-labelledby="history-title" @cancel="onCancel" @close="open = false" @click="onClick">
    <div class="flex justify-end px-4 pt-4">
      <button type="button" class="token-remove size-9" aria-label="Close" @click="open = false">
        <Icon name="x" class="size-5" />
      </button>
    </div>

    <div class="flex items-center justify-between gap-3 px-6">
      <div class="flex items-center gap-1.5">
        <h2 id="history-title" class="page-title text-3xl">History</h2>
        <button
          type="button"
          class="token-remove size-8"
          aria-label="About your history"
          aria-controls="history-info"
          :aria-expanded="showInfo"
          @click="showInfo = !showInfo"
        >
          <Icon name="info" class="size-5" />
        </button>
      </div>
      <button v-if="links.length" type="button" class="btn-secondary btn-sm" @click="history.clear()">
        <Icon name="trash" />
        Clear all
      </button>
    </div>
    <p v-show="showInfo" id="history-info" class="hint px-6 pt-2">
      Up to {{ HISTORY_LIMIT }} of your latest links, saved in this browser. Only the links are kept, not the pages.
    </p>

    <div class="min-h-0 flex-1 overflow-y-auto px-6 pt-6 pb-6">
      <details class="drawer-group" open>
        <summary>
          <Icon name="chevron-down" class="size-5" />
          <span class="font-semibold">Recently scraped</span>
          <span class="pill pill-muted ml-auto">{{ links.length }}/{{ HISTORY_LIMIT }}</span>
        </summary>

        <ul v-if="links.length" class="divide-y-2 divide-corners">
          <li v-for="link in links" :key="link.url" class="flex items-center gap-2 py-2.5 pr-3 pl-5">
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

        <p v-else class="flex items-center gap-3 px-5 py-4 text-paragraph/70">
          <Icon name="history" class="size-5 shrink-0" />
          No links yet. Scrape a page and it shows up here.
        </p>
      </details>
    </div>
  </dialog>
</template>
