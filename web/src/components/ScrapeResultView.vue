<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue"
import type { ScrapeResult } from "../api"
import Icon from "./Icon.vue"
import AnalysisView from "./AnalysisView.vue"
import { fieldsCsv, fieldsJson, fieldText } from "../fields"

const props = defineProps<{ result: ScrapeResult; url: string }>()
const emit = defineEmits<{ back: [] }>()

const host = computed(() => {
  try {
    return new URL(props.url).host.replace(/^www\./, "")
  } catch {
    return props.url
  }
})

// With LLM Assisted mode the result has what the model gave back too: the analysis,
// facts and the user's own fields, each in its own tab and each only when it was asked for.
// The model's tabs come first: they're what the mode was turned on for.
type View = "page" | "analysis" | "facts" | "fields"
const facts = computed(() => props.result.facts ?? [])
const fields = computed(() => props.result.fields ?? {})
const VIEWS = computed(() => {
  const r = props.result
  const views: { id: View; label: string }[] = []
  if (typeof r.analysis_markdown === "string") views.push({ id: "analysis", label: "Analysis" })
  if (Array.isArray(r.facts)) views.push({ id: "facts", label: "Facts" })
  if (r.fields && typeof r.fields === "object") views.push({ id: "fields", label: "Your fields" })
  return views.length ? [...views, { id: "page" as const, label: "Page" }] : []
})
const analysed = computed(() => VIEWS.value.length > 0)
const view = ref<View>(VIEWS.value[0]?.id ?? "page")

// Arrow keys move between the tabs, as in any tab list.
async function onTabKey(event: KeyboardEvent) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
  if (!step) return
  event.preventDefault()
  const views = VIEWS.value
  const i = views.findIndex((v) => v.id === view.value)
  view.value = views[(i + step + views.length) % views.length]!.id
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

// Your fields copy and download as JSON or CSV.
type FieldsFormat = "json" | "csv"
const fieldsFormat = ref<FieldsFormat>("json")

/** What Copy and Download take: the page, the analysis Markdown, the facts as JSON or the fields as JSON or CSV. */
const content = computed(() => {
  if (view.value === "analysis") return props.result.analysis_markdown ?? ""
  if (view.value === "facts") return JSON.stringify(facts.value, null, 2)
  if (view.value === "fields") return fieldsFormat.value === "json" ? fieldsJson(fields.value) : fieldsCsv(fields.value)
  return page.value
})
const extension = computed(() => {
  if (view.value === "facts") return "json"
  if (view.value === "fields") return fieldsFormat.value
  if (view.value === "analysis") return "md"
  return format.value === "markdown" ? "md" : "html"
})
const MIME = { md: "text/markdown", html: "text/html", json: "application/json", csv: "text/csv" } as const

const markdown = computed(() => props.result.site_data_as_markdown)
const stats = computed(() => [
  { value: (markdown.value.match(/\S+/g) ?? []).length, label: "words" },
  { value: (markdown.value.match(/^#{1,6}\s/gm) ?? []).length, label: "headings" },
  { value: (markdown.value.match(/\]\([^)]+\)/g) ?? []).length, label: "links" },
  ...(Array.isArray(props.result.facts) ? [{ value: facts.value.length, label: facts.value.length === 1 ? "fact" : "facts" }] : []),
])

const fileName = computed(() => {
  const suffix = view.value === "page" ? "" : `-${view.value}`
  return `${host.value.replace(/[^a-z0-9]+/gi, "-")}${suffix}.${extension.value}`
})

type CopyState = "idle" | "copied" | "failed"
const copyState = ref<CopyState>("idle")
watch([view, fieldsFormat], () => (copyState.value = "idle"))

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
          <div v-if="analysed" class="flex flex-wrap gap-1" role="tablist" aria-label="Result">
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
          <div v-else-if="view === 'fields'" class="segmented" :data-active="fieldsFormat === 'csv' ? 'second' : 'first'" role="group" aria-label="Format">
            <span class="segmented-thumb" />
            <button type="button" class="segmented-option" :aria-pressed="fieldsFormat === 'json'" @click="fieldsFormat = 'json'">
              JSON
            </button>
            <button type="button" class="segmented-option" :aria-pressed="fieldsFormat === 'csv'" @click="fieldsFormat = 'csv'">
              CSV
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
        <dl v-else-if="view === 'fields'" class="p-6">
          <div v-for="(value, key) in fields" :key="key" class="fact-row">
            <dt><code class="font-semibold break-all">{{ key }}</code></dt>
            <dd v-if="fieldText(value) !== null" class="break-words">{{ fieldText(value) }}</dd>
            <dd v-else class="text-paragraph/70">Not found on this page</dd>
          </div>
        </dl>
        <template v-else>
          <dl v-if="facts.length" class="p-6">
            <div v-for="(fact, i) in facts" :key="i" class="fact-row">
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
