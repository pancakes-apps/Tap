<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue"
import type { ScrapeResult } from "../api"
import Icon from "./Icon.vue"
import AnalysisView from "./AnalysisView.vue"

const props = defineProps<{ result: ScrapeResult; url: string }>()
const emit = defineEmits<{ back: [] }>()

const host = computed(() => {
  try {
    return new URL(props.url).host.replace(/^www\./, "")
  } catch {
    return props.url
  }
})

// With LLM Assisted mode the result has the model's analysis and facts too, each in its own tab.
// The analysis comes first: it's what the mode was turned on for.
type View = "page" | "analysis" | "facts"
const analysed = computed(() => typeof props.result.analysis_markdown === "string")
const facts = computed(() => props.result.facts ?? [])
const view = ref<View>(analysed.value ? "analysis" : "page")
const VIEWS: { id: View; label: string }[] = [
  { id: "analysis", label: "Analysis" },
  { id: "facts", label: "Facts" },
  { id: "page", label: "Page" },
]

// Arrow keys move between the tabs, as in any tab list.
async function onTabKey(event: KeyboardEvent) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
  if (!step) return
  event.preventDefault()
  const i = VIEWS.findIndex((v) => v.id === view.value)
  view.value = VIEWS[(i + step + VIEWS.length) % VIEWS.length]!.id
  await nextTick()
  document.getElementById(`tab-${view.value}`)?.focus()
}

// Markdown first: it's the clean version most people want.
type Format = "markdown" | "html"
const format = ref<Format>("markdown")
const page = computed(() =>
  format.value === "markdown" ? props.result.site_data_as_markdown : props.result.site_data_as_html,
)
const lines = computed(() => page.value.split("\n"))

/** What Copy and Download take: the page, the analysis Markdown or the facts as JSON. */
const content = computed(() => {
  if (view.value === "analysis") return props.result.analysis_markdown ?? ""
  if (view.value === "facts") return JSON.stringify(facts.value, null, 2)
  return page.value
})
const extension = computed(() => {
  if (view.value === "facts") return "json"
  if (view.value === "analysis") return "md"
  return format.value === "markdown" ? "md" : "html"
})
const MIME = { md: "text/markdown", html: "text/html", json: "application/json" } as const

const markdown = computed(() => props.result.site_data_as_markdown)
const stats = computed(() => [
  { value: (markdown.value.match(/\S+/g) ?? []).length, label: "words" },
  { value: (markdown.value.match(/^#{1,6}\s/gm) ?? []).length, label: "headings" },
  { value: (markdown.value.match(/\]\([^)]+\)/g) ?? []).length, label: "links" },
  ...(analysed.value ? [{ value: facts.value.length, label: facts.value.length === 1 ? "fact" : "facts" }] : []),
])

const fileName = computed(() => {
  const suffix = view.value === "page" ? "" : `-${view.value}`
  return `${host.value.replace(/[^a-z0-9]+/gi, "-")}${suffix}.${extension.value}`
})

type CopyState = "idle" | "copied" | "failed"
const copyState = ref<CopyState>("idle")
watch(view, () => (copyState.value = "idle"))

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
  const href = URL.createObjectURL(new Blob([content.value], { type: MIME[extension.value] }))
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
        <div class="flex flex-wrap items-center gap-3">
          <div v-if="analysed" class="flex gap-1" role="tablist" aria-label="Result">
            <button
              v-for="v in VIEWS"
              :id="`tab-${v.id}`"
              :key="v.id"
              type="button"
              role="tab"
              class="tab"
              aria-controls="result-panel"
              :aria-selected="view === v.id"
              :tabindex="view === v.id ? 0 : -1"
              @click="view = v.id"
              @keydown="onTabKey"
            >
              {{ v.label }}
            </button>
          </div>
          <div v-if="view === 'page'" class="segmented" :data-active="format === 'html' ? 'second' : 'first'" role="group" aria-label="Format">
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
            Download .{{ extension }}
          </button>
        </div>
      </div>

      <div
        id="result-panel"
        class="scroll-pane"
        :role="analysed ? 'tabpanel' : undefined"
        :aria-labelledby="analysed ? `tab-${view}` : undefined"
      >
        <div v-if="view === 'page'" class="code-view px-2 py-4">
          <span v-for="(line, i) in lines" :key="i" class="code-line">{{ line || " " }}</span>
        </div>
        <AnalysisView v-else-if="view === 'analysis'" :markdown="result.analysis_markdown ?? ''" class="max-w-3xl p-6" />
        <template v-else>
          <dl v-if="facts.length" class="p-6">
            <div
              v-for="(fact, i) in facts"
              :key="i"
              class="grid gap-x-6 gap-y-1 border-t-2 border-corners py-3 first:border-t-0 first:pt-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
            >
              <dt class="font-semibold break-words">{{ fact.label }}</dt>
              <dd class="break-words">{{ fact.value }}</dd>
            </div>
          </dl>
          <p v-else class="hint p-6">The model didn't find any facts on this page.</p>
        </template>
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
