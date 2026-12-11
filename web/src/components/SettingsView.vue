<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from "vue"
import { storeToRefs } from "pinia"
import Icon from "./Icon.vue"
import { deleteModel, getModels, getServerStatus, type ModelList, type ServerStatus } from "../api"
import { formatBytes, quantLabel } from "../format"
import { shortModelName, type InstalledModel } from "../../../shared/model-lookup"
import { useSettingsStore } from "../stores/settings"
import {
  BULLET_MARKERS,
  DEFAULT_SETTINGS,
  MAX_TAGS,
  MAX_USER_AGENT_LENGTH,
  TAG_PATTERN,
  TIMEOUT_RANGE,
  type ResourceType,
  type WaitUntil,
} from "../../../shared/scrape-settings"

const emit = defineEmits<{ back: [] }>()

// The sandbox is set where Tap runs (TAP_NO_SANDBOX in .env), so it's read from the server.
const SANDBOX_DOCS = "https://github.com/pancakes-apps/Tap#running-on-linux-and-docker"
const status = ref<ServerStatus | null>(null)
onMounted(async () => {
  status.value = await getServerStatus()
})

// Models downloaded for LLM Assisted, from GET /llm/models. Undefined while loading, null if the server didn't answer.
const modelList = ref<ModelList | null>()
onMounted(async () => {
  modelList.value = await getModels()
})

const keyOf = (m: InstalledModel) => `${m.model}/${m.file}`
const modelName = (m: InstalledModel) => `${shortModelName(m.model)} ${quantLabel(m)}`

// Deleting takes two clicks: Delete opens a confirm step in the model's row.
const confirming = ref<string | null>(null)
const deleting = ref<string | null>(null)
const deleteError = ref<{ key: string; message: string } | null>(null)

async function askToDelete(m: InstalledModel) {
  confirming.value = keyOf(m)
  deleteError.value = null
  await nextTick()
  document.getElementById(`keep-${keyOf(m)}`)?.focus()
}

async function keep(m: InstalledModel) {
  confirming.value = null
  await nextTick()
  document.getElementById(`delete-${keyOf(m)}`)?.focus()
}

async function confirmDelete(m: InstalledModel) {
  const key = keyOf(m)
  const index = modelList.value?.models.findIndex((x) => keyOf(x) === key) ?? 0
  deleting.value = key
  try {
    const list = await deleteModel(m.model, m.file)
    modelList.value = list
    confirming.value = null
    // Its row is gone: keep focus in the card, on the next model or the card's title.
    const next = list.models[index] ?? list.models[index - 1]
    await nextTick()
    document.getElementById(next ? `delete-${keyOf(next)}` : "models-title")?.focus()
  } catch (err) {
    deleteError.value = { key, message: (err as Error).message }
    confirming.value = null
    await nextTick()
    document.getElementById(`delete-${key}`)?.focus()
  } finally {
    deleting.value = null
  }
}

const store = useSettingsStore()
const { settings, isDefault } = storeToRefs(store)

const waitOptions: { value: WaitUntil; label: string; hint: string }[] = [
  { value: "networkidle2", label: "When the page goes quiet", hint: "Recommended. Waits until at most two downloads are still running." },
  { value: "networkidle0", label: "When the page goes silent", hint: "Waits until nothing downloads at all. Slower, but catches late content." },
  { value: "load", label: "When the page has loaded", hint: "Doesn't wait for content that arrives after the page loads." },
  { value: "domcontentloaded", label: "As soon as the HTML is ready", hint: "Fastest. Content added later by scripts may be missing." },
]

const resourceOptions: { value: ResourceType; label: string }[] = [
  { value: "image", label: "Images" },
  { value: "font", label: "Fonts" },
  { value: "media", label: "Video and audio" },
  { value: "stylesheet", label: "Stylesheets" },
]

// Timeout and user agent are typed in, so they are checked before they are saved.
const timeout = ref(String(settings.value.timeoutSeconds))
const timeoutError = ref("")
watch(timeout, (value) => {
  const n = Number(value)
  if (!Number.isInteger(n) || n < TIMEOUT_RANGE.min || n > TIMEOUT_RANGE.max) {
    timeoutError.value = `Enter a whole number from ${TIMEOUT_RANGE.min} to ${TIMEOUT_RANGE.max}.`
    return
  }
  timeoutError.value = ""
  settings.value.timeoutSeconds = n
})

const userAgent = ref(settings.value.userAgent)
const userAgentError = ref("")
watch(userAgent, (value) => {
  if (!/^[\x20-\x7E]*$/.test(value)) {
    userAgentError.value = "Use plain letters, numbers and punctuation only."
    return
  }
  userAgentError.value = ""
  settings.value.userAgent = value.trim()
})

// Tags: typed one at a time or several at once, separated by spaces or commas.
const newTags = ref("")
const tagError = ref("")

function addTags() {
  const names = newTags.value.toLowerCase().split(/[\s,<>]+/).filter(Boolean)
  if (!names.length) return
  const bad = names.find((n) => !TAG_PATTERN.test(n))
  if (bad) {
    tagError.value = `"${bad}" isn't a tag name. Use names like nav or footer, without the < and >.`
    return
  }
  const merged = [...new Set([...settings.value.removeTags, ...names])]
  if (merged.length > MAX_TAGS) {
    tagError.value = `You can remove up to ${MAX_TAGS} kinds of tags.`
    return
  }
  settings.value.removeTags = merged
  newTags.value = ""
  tagError.value = ""
}

function removeTag(tag: string) {
  settings.value.removeTags = settings.value.removeTags.filter((t) => t !== tag)
}

function reset() {
  store.reset()
  timeout.value = String(DEFAULT_SETTINGS.timeoutSeconds)
  userAgent.value = DEFAULT_SETTINGS.userAgent
  newTags.value = ""
  tagError.value = ""
}
</script>

<template>
  <section class="mx-auto w-full max-w-3xl">
    <button type="button" class="btn-secondary btn-sm" @click="emit('back')">
      <Icon name="arrow-left" />
      Back to scraping
    </button>

    <div class="mt-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 class="page-title">Scraper settings</h2>
        <p class="hint mt-1 flex items-start gap-1.5">
          <Icon name="check" class="mt-0.5 size-4" />
          Changes are saved in this browser as you make them.
        </p>
      </div>
      <button type="button" class="btn-secondary btn-sm" :disabled="isDefault" @click="reset">
        <Icon name="refresh" />
        Reset to defaults
      </button>
    </div>

    <div class="mt-6 grid gap-6">
      <!-- loading -->
      <section class="card" aria-labelledby="loading-title">
        <h3 id="loading-title" class="card-title">Page loading</h3>
        <p class="hint">When Tap stops waiting and reads the page.</p>

        <div class="mt-4 grid gap-2" role="radiogroup" aria-label="Read the page">
          <label v-for="o in waitOptions" :key="o.value" class="option-card">
            <input v-model="settings.waitUntil" type="radio" name="wait-until" :value="o.value">
            <span class="font-medium">{{ o.label }}</span>
            <span class="hint w-full pl-5">{{ o.hint }}</span>
          </label>
        </div>

        <div class="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <label for="timeout" class="field-label">Give up after (seconds)</label>
            <input
              id="timeout"
              v-model="timeout"
              type="number"
              inputmode="numeric"
              :min="TIMEOUT_RANGE.min"
              :max="TIMEOUT_RANGE.max"
              class="input mt-2"
              :aria-invalid="timeoutError ? 'true' : undefined"
              aria-describedby="timeout-hint"
            >
            <p v-if="timeoutError" id="timeout-hint" class="field-error mt-1">{{ timeoutError }}</p>
            <p v-else id="timeout-hint" class="hint mt-1">From {{ TIMEOUT_RANGE.min }} to {{ TIMEOUT_RANGE.max }}. Slow pages need more.</p>
          </div>

          <div>
            <span class="field-label">Scripts</span>
            <label class="option-card mt-2">
              <input v-model="settings.javaScript" type="checkbox">
              <span class="font-medium">Run the page's JavaScript</span>
              <span class="hint w-full pl-5">Most sites need it to show their content.</span>
            </label>
          </div>
        </div>
      </section>

      <!-- downloads -->
      <section class="card" aria-labelledby="downloads-title">
        <h3 id="downloads-title" class="card-title">Skip downloading</h3>
        <p class="hint">Tap never keeps these, so skipping them makes scraping faster.</p>
        <div class="mt-4 grid gap-2 sm:grid-cols-2">
          <label v-for="o in resourceOptions" :key="o.value" class="option-card">
            <input v-model="settings.skipResources" type="checkbox" :value="o.value">
            {{ o.label }}
          </label>
        </div>
      </section>

      <!-- tags -->
      <section class="card" aria-labelledby="tags-title">
        <h3 id="tags-title" class="card-title">Remove from the page</h3>
        <p class="hint">These HTML tags, and everything inside them, are taken out before the page becomes Markdown.</p>

        <ul v-if="settings.removeTags.length" class="mt-4 flex flex-wrap gap-2" aria-label="Tags to remove">
          <li v-for="tag in settings.removeTags" :key="tag" class="token">
            {{ tag }}
            <button type="button" class="token-remove" :aria-label="`Keep ${tag} tags`" @click="removeTag(tag)">
              <Icon name="x" class="size-3.5" />
            </button>
          </li>
        </ul>
        <p v-else class="hint mt-4">Nothing is removed. Tap keeps the whole page.</p>

        <form class="mt-4 flex gap-2" @submit.prevent="addTags">
          <label for="new-tags" class="sr-only">Tags to remove</label>
          <input
            id="new-tags"
            v-model="newTags"
            type="text"
            autocomplete="off"
            spellcheck="false"
            class="input"
            placeholder="nav footer aside"
            :aria-invalid="tagError ? 'true' : undefined"
            aria-describedby="tags-hint"
            @input="tagError = ''"
          >
          <button type="submit" class="btn-secondary shrink-0">
            <Icon name="plus" />
            Add
          </button>
        </form>
        <p v-if="tagError" id="tags-hint" class="field-error mt-1">{{ tagError }}</p>
        <p v-else id="tags-hint" class="hint mt-1">Separate several with spaces or commas.</p>
      </section>

      <!-- markdown -->
      <section class="card" aria-labelledby="markdown-title">
        <h3 id="markdown-title" class="card-title">Markdown</h3>
        <p class="hint">How the scraped text is written out.</p>

        <div class="mt-4 grid gap-5 sm:grid-cols-3">
          <div>
            <span class="field-label">Headings</span>
            <div
              class="segmented mt-2"
              :data-active="settings.markdown.headingStyle === 'atx' ? 'second' : 'first'"
              role="group"
              aria-label="Headings"
            >
              <span class="segmented-thumb" />
              <button type="button" class="segmented-option" :aria-pressed="settings.markdown.headingStyle === 'setext'" @click="settings.markdown.headingStyle = 'setext'">
                Underlined
              </button>
              <button type="button" class="segmented-option" :aria-pressed="settings.markdown.headingStyle === 'atx'" @click="settings.markdown.headingStyle = 'atx'">
                # Hashes
              </button>
            </div>
          </div>

          <div>
            <span class="field-label">Code blocks</span>
            <div
              class="segmented mt-2"
              :data-active="settings.markdown.codeBlockStyle === 'fenced' ? 'second' : 'first'"
              role="group"
              aria-label="Code blocks"
            >
              <span class="segmented-thumb" />
              <button type="button" class="segmented-option" :aria-pressed="settings.markdown.codeBlockStyle === 'indented'" @click="settings.markdown.codeBlockStyle = 'indented'">
                Indented
              </button>
              <button type="button" class="segmented-option" :aria-pressed="settings.markdown.codeBlockStyle === 'fenced'" @click="settings.markdown.codeBlockStyle = 'fenced'">
                ``` Fenced
              </button>
            </div>
          </div>

          <div>
            <span id="bullets-label" class="field-label">List bullets</span>
            <div class="mt-2 flex gap-2" role="radiogroup" aria-labelledby="bullets-label">
              <label v-for="b in BULLET_MARKERS" :key="b" class="option-card">
                <input v-model="settings.markdown.bulletListMarker" type="radio" name="bullet" :value="b">
                <code class="font-semibold">{{ b }}</code>
              </label>
            </div>
          </div>
        </div>
      </section>

      <!-- browser -->
      <section class="card" aria-labelledby="browser-title">
        <h3 id="browser-title" class="card-title">Browser</h3>
        <label for="user-agent" class="field-label mt-4 block">User agent</label>
        <input
          id="user-agent"
          v-model="userAgent"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :maxlength="MAX_USER_AGENT_LENGTH"
          class="input mt-2"
          placeholder="Leave empty to use Chrome's own"
          :aria-invalid="userAgentError ? 'true' : undefined"
          aria-describedby="ua-hint"
        >
        <p v-if="userAgentError" id="ua-hint" class="field-error mt-1">{{ userAgentError }}</p>
        <p v-else id="ua-hint" class="hint mt-1">How Tap introduces itself to websites. Some sites show different pages to different browsers.</p>

        <!-- sandbox: set in Tap's config on the server, not in this browser -->
        <div class="mt-6">
          <div class="flex flex-wrap items-center gap-2">
            <h4 class="field-label">Sandbox</h4>
            <span v-if="status?.chromeSandbox === true" class="pill pill-ok">
              <Icon name="lock" class="size-3.5" />
              On
            </span>
            <span v-else-if="status?.chromeSandbox === false" class="pill pill-warn">Off</span>
          </div>
          <p class="hint mt-1">
            Chrome opens every page in a locked box, so even a page that breaks the browser can't reach your files.
            It's on for everyone by default.
          </p>
          <p v-if="status?.chromeSandbox === false" class="hint mt-2">
            It's off because <code class="font-semibold">TAP_NO_SANDBOX</code> is set in Tap's config.
            To turn it back on, remove it from the <code class="font-semibold">.env</code> file in Tap's folder (or from how you start Tap) and restart Tap.
          </p>
          <p v-else class="hint mt-2">
            This isn't saved in the browser: it's part of Tap's config. Only if Chrome can't start on your machine,
            turn it off by adding <code class="font-semibold">TAP_NO_SANDBOX=1</code> to the <code class="font-semibold">.env</code> file in Tap's folder, then restart Tap.
          </p>
          <a :href="SANDBOX_DOCS" target="_blank" rel="noopener" class="btn-secondary btn-sm mt-3">
            <Icon name="github" />
            Running on Linux and Docker
          </a>
        </div>
      </section>

      <!-- models: files on this computer, read from the server -->
      <section class="card" aria-labelledby="models-title">
        <h3 id="models-title" class="card-title" tabindex="-1">Models</h3>
        <p class="hint">
          The models LLM Assisted downloaded. They stay on this computer, in the <code class="font-semibold">models</code> folder in Tap's folder,
          so the next run doesn't download them again.
        </p>

        <p v-if="modelList === undefined" class="hint mt-4">Looking for your models...</p>
        <p v-else-if="modelList === null" class="field-error mt-4">
          Couldn't get your models from Tap's server. Check that it's running, then open Settings again.
        </p>

        <template v-else-if="modelList.models.length">
          <div class="mt-4 flex flex-wrap gap-2">
            <span class="stat"><b>{{ modelList.models.length }}</b> {{ modelList.models.length === 1 ? "model" : "models" }}</span>
            <span class="stat"><b>{{ formatBytes(modelList.totalBytes) }}</b> in all</span>
          </div>

          <ul class="row-list mt-3" aria-label="Downloaded models">
            <li v-for="m in modelList.models" :key="keyOf(m)" class="py-3">
              <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div class="min-w-0 flex-1">
                  <p class="font-semibold">{{ shortModelName(m.model) }}</p>
                  <p class="hint truncate" :title="`${m.model}/${m.file}`">{{ quantLabel(m) }} · {{ formatBytes(m.size) }} · {{ m.model }}</p>
                </div>

                <button
                  v-if="confirming !== keyOf(m)"
                  :id="`delete-${keyOf(m)}`"
                  type="button"
                  class="btn-secondary btn-sm shrink-0"
                  :aria-label="`Delete ${modelName(m)}`"
                  @click="askToDelete(m)"
                >
                  <Icon name="trash" />
                  Delete
                </button>
              </div>

              <div v-if="confirming === keyOf(m)" class="notice mt-3" role="group" :aria-label="`Delete ${modelName(m)}?`">
                <p>
                  Delete {{ modelName(m) }} and free {{ formatBytes(m.size) }}?
                  To use it again, LLM Assisted downloads it again.
                </p>
                <div class="mt-3 flex flex-wrap gap-2">
                  <button type="button" class="btn btn-sm" :disabled="deleting === keyOf(m)" @click="confirmDelete(m)">
                    <Icon name="trash" />
                    {{ deleting === keyOf(m) ? "Deleting..." : "Delete it" }}
                  </button>
                  <button :id="`keep-${keyOf(m)}`" type="button" class="btn-secondary btn-sm" :disabled="deleting === keyOf(m)" @click="keep(m)">
                    Keep it
                  </button>
                </div>
              </div>

              <p v-if="deleteError?.key === keyOf(m)" class="field-error mt-2" role="alert">{{ deleteError.message }}</p>
            </li>
          </ul>
        </template>

        <p v-else class="mt-4 flex items-center gap-3 text-paragraph/70">
          <Icon name="sparkles" class="size-5 shrink-0" />
          No models yet. They show up here after your first LLM Assisted run.
        </p>
      </section>
    </div>
  </section>
</template>
