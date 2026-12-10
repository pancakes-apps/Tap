<script setup lang="ts">
import { computed, ref } from "vue"
import type { ScrapeResult } from "../api"
import Icon from "./Icon.vue"

const props = defineProps<{ result: ScrapeResult; url: string }>()
const emit = defineEmits<{ back: [] }>()

const host = computed(() => {
  try {
    return new URL(props.url).host.replace(/^www\./, "")
  } catch {
    return props.url
  }
})

// Markdown first: it's the clean version most people want.
type Format = "markdown" | "html"
const format = ref<Format>("markdown")
const content = computed(() =>
  format.value === "markdown" ? props.result.site_data_as_markdown : props.result.site_data_as_html,
)
const lines = computed(() => content.value.split("\n"))

const markdown = computed(() => props.result.site_data_as_markdown)
const stats = computed(() => [
  { value: (markdown.value.match(/\S+/g) ?? []).length, label: "words" },
  { value: (markdown.value.match(/^#{1,6}\s/gm) ?? []).length, label: "headings" },
  { value: (markdown.value.match(/\]\([^)]+\)/g) ?? []).length, label: "links" },
])

const fileName = computed(() => `${host.value.replace(/[^a-z0-9]+/gi, "-")}.${format.value === "markdown" ? "md" : "html"}`)

type CopyState = "idle" | "copied" | "failed"
const copyState = ref<CopyState>("idle")

async function copy() {
  copyState.value = (await writeClipboard(content.value)) ? "copied" : "failed"
  setTimeout(() => (copyState.value = "idle"), 2200)
}

// The Clipboard API needs permission and a secure page; fall back to the older copy command.
async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = Object.assign(document.createElement("textarea"), { value: text })
    area.setAttribute("readonly", "")
    area.style.position = "fixed"
    area.style.opacity = "0"
    document.body.append(area)
    area.select()
    const ok = document.execCommand("copy")
    area.remove()
    return ok
  }
}

const COPY_LABEL = { idle: "Copy", copied: "Copied", failed: "Couldn't copy" } as const
const COPY_ICON = { idle: "copy", copied: "check", failed: "alert" } as const

function download() {
  const type = format.value === "markdown" ? "text/markdown" : "text/html"
  const href = URL.createObjectURL(new Blob([content.value], { type }))
  const a = Object.assign(document.createElement("a"), { href, download: fileName.value })
  a.click()
  URL.revokeObjectURL(href)
}
</script>

<template>
  <section class="w-full">
    <button type="button" class="btn-secondary btn-sm" @click="emit('back')">
      <Icon name="arrow-left" />
      Scrape another page
    </button>

    <div class="mt-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div class="min-w-0">
        <p class="flex items-center gap-1.5 text-paragraph/70">
          <Icon name="globe" />
          Freshly scraped from
        </p>
        <h2 class="display mt-1 text-4xl break-all sm:text-5xl">{{ host }}</h2>
      </div>
      <ul class="flex flex-wrap gap-2">
        <li v-for="s in stats" :key="s.label" class="stat">
          <b>{{ s.value.toLocaleString() }}</b>{{ s.label }}
        </li>
      </ul>
    </div>

    <div class="card mt-6 p-0">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b-2 border-corners px-4 py-3">
        <div class="segmented" :data-active="format === 'html' ? 'second' : 'first'" role="group" aria-label="Format">
          <span class="segmented-thumb" />
          <button type="button" class="segmented-option" :aria-pressed="format === 'markdown'" @click="format = 'markdown'">
            <Icon name="file" class="size-4" />
            Markdown
          </button>
          <button type="button" class="segmented-option" :aria-pressed="format === 'html'" @click="format = 'html'">
            <Icon name="globe" class="size-4" />
            HTML
          </button>
        </div>

        <div class="flex gap-2">
          <button type="button" class="btn-secondary btn-sm" aria-live="polite" @click="copy">
            <Transition name="swap" mode="out-in">
              <Icon :key="copyState" :name="COPY_ICON[copyState]" />
            </Transition>
            {{ COPY_LABEL[copyState] }}
          </button>
          <button type="button" class="btn btn-sm" @click="download">
            <Icon name="download" />
            Download {{ format === "markdown" ? ".md" : ".html" }}
          </button>
        </div>
      </div>

      <div class="scroll-pane px-2 py-4">
        <div class="code-view">
          <span v-for="(line, i) in lines" :key="i" class="code-line">{{ line || " " }}</span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.swap-enter-active {
    animation: var(--animate-pop);
}

.swap-leave-active {
    transition: opacity 100ms ease;
}

.swap-leave-to {
    opacity: 0;
}
</style>
