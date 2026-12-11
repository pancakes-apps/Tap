<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from "vue"
import { storeToRefs } from "pinia"
import Icon from "./Icon.vue"
import NumberField from "./NumberField.vue"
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
import {
  CONTEXT_SIZE_RANGE,
  FACTS_RANGE,
  FIELD_TYPE_LABELS,
  FIELD_TYPES,
  fieldDescriptionProblem,
  fieldKeyProblem,
  KEY_POINTS_RANGE,
  MAX_FIELD_DESCRIPTION_LENGTH,
  MAX_FIELD_KEY_LENGTH,
  MAX_FIELDS,
  RECOMMENDED_FIELDS,
  MAX_INSTRUCTIONS_LENGTH,
  MAX_TOKENS_RANGE,
  SECTION_LINES_RANGE,
  TEMPERATURE_RANGE,
  type FieldType,
  type LlmField,
  type LlmSettings,
} from "../../../shared/llm-settings"

const props = withDefaults(defineProps<{ initialPart?: "scraping" | "llm" }>(), { initialPart: "scraping" })
const emit = defineEmits<{ back: [] }>()

// Two parts, switched by tabs: the scraper's settings and LLM Assisted's.
type Part = "scraping" | "llm"
const PARTS: { id: Part; label: string; icon: "globe" | "sparkles" }[] = [
  { id: "scraping", label: "Scraping", icon: "globe" },
  { id: "llm", label: "LLM Assisted", icon: "sparkles" },
]
const part = ref<Part>(props.initialPart)
// Opened from the LLM Assisted panel's settings button: that button is gone, so focus goes to the part's tab.
onMounted(() => {
  if (props.initialPart === "llm") document.getElementById("part-llm")?.focus()
})

// Arrow keys move between the tabs, as in any tab list.
async function onTabKey(event: KeyboardEvent) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
  if (!step) return
  event.preventDefault()
  const i = PARTS.findIndex((p) => p.id === part.value)
  part.value = PARTS[(i + step + PARTS.length) % PARTS.length]!.id
  await nextTick()
  document.getElementById(`part-${part.value}`)?.focus()
}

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
const { settings, llmSettings, isScrapingDefault, isLlmDefault } = storeToRefs(store)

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

// The user agent is typed in, so it's checked before it's saved (numbers are checked by NumberField).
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

function resetScraping() {
  store.resetScraping()
  userAgent.value = DEFAULT_SETTINGS.userAgent
  newTags.value = ""
  tagError.value = ""
}

// ----- LLM Assisted -----

const deviceOptions: { value: LlmSettings["device"]; label: string; hint: string }[] = [
  { value: "auto", label: "Auto", hint: "Uses the graphics card when there is one. Fastest." },
  { value: "cpu", label: "CPU only", hint: "Slower, but leaves the graphics card free for other apps." },
]

type Output = keyof LlmSettings["outputs"]
const outputOptions: { value: Output; label: string; hint: string }[] = [
  { value: "summary", label: "Summary and key points", hint: "What each part of the page is about. The Analysis tab." },
  { value: "facts", label: "Facts", hint: "Names, numbers, dates and prices the model finds. The Facts tab." },
  { value: "fields", label: "Your fields", hint: "The fields you set up below, filled in as JSON. The Your fields tab." },
]

/** Whether these outputs give the model something to do ("Your fields" counts only with fields). */
const givesSomething = (o: LlmSettings["outputs"], fields: LlmField[]) => o.summary || o.facts || (o.fields && fields.length > 0)

/** An output that can't be turned off: it's the last one giving the model something to do. */
function lastOutput(name: Output): boolean {
  const o = llmSettings.value.outputs
  return o[name] && !givesSomething({ ...o, [name]: false }, llmSettings.value.fields)
}

// Your fields: added and edited through the form under the list, so what's saved is always valid.
const fieldKey = ref("")
const fieldDescription = ref("")
const fieldType = ref<FieldType>("text")
/** The key of the field being edited in the form; null when adding one. */
const editing = ref<string | null>(null)
const fieldKeyError = ref("")
const fieldDescriptionError = ref("")
/** Read out after adding, saving or removing a field. */
const fieldStatus = ref("")

function clearFieldForm() {
  fieldKey.value = ""
  fieldDescription.value = ""
  fieldType.value = "text"
  editing.value = null
  fieldKeyError.value = ""
  fieldDescriptionError.value = ""
}

async function saveField() {
  const key = fieldKey.value.trim()
  const description = fieldDescription.value.trim().replace(/\s+/g, " ")
  const others = llmSettings.value.fields.map((f) => f.key).filter((k) => k !== editing.value)
  fieldKeyError.value = fieldKeyProblem(key, others)
  fieldDescriptionError.value = fieldDescriptionProblem(description)
  if (fieldKeyError.value || fieldDescriptionError.value) {
    await nextTick()
    document.getElementById(fieldKeyError.value ? "field-key" : "field-description")?.focus()
    return
  }

  const field: LlmField = { key, description, type: fieldType.value }
  const fields = llmSettings.value.fields
  const at = fields.findIndex((f) => f.key === editing.value)
  if (at >= 0) {
    fields.splice(at, 1, field)
    fieldStatus.value = `Saved ${key}.`
    clearFieldForm()
    await nextTick()
    document.getElementById(`edit-field-${key}`)?.focus()
    return
  }
  if (fields.length >= MAX_FIELDS) return
  fields.push(field)
  fieldStatus.value = `Added ${key}.`
  clearFieldForm()
  await nextTick()
  document.getElementById("field-key")?.focus()
}

async function editField(field: LlmField) {
  editing.value = field.key
  fieldKey.value = field.key
  fieldDescription.value = field.description
  fieldType.value = field.type
  fieldKeyError.value = ""
  fieldDescriptionError.value = ""
  await nextTick()
  document.getElementById("field-key")?.focus()
}

async function removeField(field: LlmField) {
  const fields = llmSettings.value.fields
  const index = fields.findIndex((f) => f.key === field.key)
  fields.splice(index, 1)
  if (editing.value === field.key) clearFieldForm()
  fieldStatus.value = `Removed ${field.key}.`
  // The model needs something to give back: with no fields left, Summary comes back on.
  if (!givesSomething(llmSettings.value.outputs, fields)) {
    llmSettings.value.outputs.summary = true
    fieldStatus.value = `Removed ${field.key}. Summary and key points is back on, so the model has something to give back.`
  }
  await nextTick()
  const next = fields[index] ?? fields[index - 1]
  document.getElementById(next ? `remove-field-${next.key}` : "fields-title")?.focus()
}

function resetLlm() {
  store.resetLlm()
  clearFieldForm()
  fieldStatus.value = ""
}
</script>

<template>
  <section class="mx-auto w-full max-w-3xl">
    <button type="button" class="btn-secondary btn-sm" @click="emit('back')">
      <Icon name="arrow-left" />
      Back to scraping
    </button>

    <div class="mt-6">
      <h2 class="page-title">Settings</h2>
      <p class="hint mt-1 flex items-start gap-1.5">
        <Icon name="check" class="mt-0.5 size-4" />
        Changes are saved in this browser as you make them.
      </p>
    </div>

    <div class="mt-6 flex flex-wrap items-center justify-between gap-3">
      <div class="segmented" :data-active="part === 'llm' ? 'second' : 'first'" role="tablist" aria-label="Settings">
        <span class="segmented-thumb" />
        <button
          v-for="p in PARTS"
          :id="`part-${p.id}`"
          :key="p.id"
          type="button"
          role="tab"
          class="segmented-option"
          :aria-controls="`panel-${p.id}`"
          :aria-selected="part === p.id"
          :tabindex="part === p.id ? 0 : -1"
          @click="part = p.id"
          @keydown="onTabKey"
        >
          <Icon :name="p.icon" class="size-4" />
          {{ p.label }}
        </button>
      </div>
      <button v-if="part === 'scraping'" type="button" class="btn-secondary btn-sm" :disabled="isScrapingDefault" @click="resetScraping">
        <Icon name="refresh" />
        Reset scraping to defaults
      </button>
      <button v-else type="button" class="btn-secondary btn-sm" :disabled="isLlmDefault" @click="resetLlm">
        <Icon name="refresh" />
        Reset LLM Assisted to defaults
      </button>
    </div>

    <div v-show="part === 'scraping'" id="panel-scraping" class="mt-6 grid gap-6" role="tabpanel" aria-labelledby="part-scraping">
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
          <NumberField
            id="timeout"
            v-model="settings.timeoutSeconds"
            label="Give up after (seconds)"
            :hint="`From ${TIMEOUT_RANGE.min} to ${TIMEOUT_RANGE.max}. Slow pages need more.`"
            :min="TIMEOUT_RANGE.min"
            :max="TIMEOUT_RANGE.max"
          />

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

    </div>

    <div v-show="part === 'llm'" id="panel-llm" class="mt-6 grid gap-6" role="tabpanel" aria-labelledby="part-llm">
      <!-- how the model runs -->
      <section class="card" aria-labelledby="run-title">
        <h3 id="run-title" class="card-title">How the model runs</h3>
        <p class="hint">Sent with every LLM Assisted run. The defaults suit most pages and models.</p>

        <div class="mt-5 grid gap-5 sm:grid-cols-3">
          <NumberField
            id="temperature"
            v-model="llmSettings.temperature"
            label="Temperature"
            hint="0 keeps answers steady. Higher lets the model vary them."
            :min="TEMPERATURE_RANGE.min"
            :max="TEMPERATURE_RANGE.max"
            :integer="false"
            :step="0.1"
          />
          <NumberField
            id="max-tokens"
            v-model="llmSettings.maxTokens"
            label="Longest answer (tokens)"
            hint="Per section. Leave empty for the model's own limit."
            :min="MAX_TOKENS_RANGE.min"
            :max="MAX_TOKENS_RANGE.max"
            optional
            placeholder="The model's own"
          />
          <NumberField
            id="context-size"
            v-model="llmSettings.contextSize"
            label="Context size (tokens)"
            hint="How much the model holds at once. Leave empty to fit this computer."
            :min="CONTEXT_SIZE_RANGE.min"
            :max="CONTEXT_SIZE_RANGE.max"
            optional
            placeholder="Auto"
          />
        </div>

        <div class="mt-5">
          <span id="device-label" class="field-label">Where it runs</span>
          <div class="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-labelledby="device-label">
            <label v-for="o in deviceOptions" :key="o.value" class="option-card">
              <input v-model="llmSettings.device" type="radio" name="device" :value="o.value">
              <span class="font-medium">{{ o.label }}</span>
              <span class="hint w-full pl-5">{{ o.hint }}</span>
            </label>
          </div>
        </div>

        <div class="mt-5 grid gap-5 sm:grid-cols-3">
          <NumberField
            id="section-lines"
            v-model="llmSettings.sectionLines"
            label="Section length (lines)"
            :hint="`The model reads the page this many lines at a time. From ${SECTION_LINES_RANGE.min} to ${SECTION_LINES_RANGE.max.toLocaleString('en')}.`"
            :min="SECTION_LINES_RANGE.min"
            :max="SECTION_LINES_RANGE.max"
          />
          <NumberField
            id="max-key-points"
            v-model="llmSettings.maxKeyPoints"
            label="Most key points"
            hint="Per section."
            :min="KEY_POINTS_RANGE.min"
            :max="KEY_POINTS_RANGE.max"
          />
          <NumberField
            id="max-facts"
            v-model="llmSettings.maxFacts"
            label="Most facts"
            hint="Per section."
            :min="FACTS_RANGE.min"
            :max="FACTS_RANGE.max"
          />
        </div>

        <label class="option-card mt-5">
          <input v-model="llmSettings.carrySummary" type="checkbox">
          <span class="font-medium">Tell each section what the one before was about</span>
          <span class="hint w-full pl-5">Helps the model skip what it already said. Turn it off if it keeps repeating the first section.</span>
        </label>

        <div class="mt-5">
          <label for="instructions" class="field-label">Your instructions</label>
          <textarea
            id="instructions"
            v-model="llmSettings.instructions"
            rows="4"
            :maxlength="MAX_INSTRUCTIONS_LENGTH"
            class="input mt-2"
            placeholder="Like: answer in German, or leave out cookie banners"
            aria-describedby="instructions-hint"
          />
          <p id="instructions-hint" class="hint mt-1">
            Added after Tap's own prompt; they can't change the shape of the answer.
            {{ llmSettings.instructions.length.toLocaleString("en") }} of {{ MAX_INSTRUCTIONS_LENGTH.toLocaleString("en") }} characters.
          </p>
        </div>
      </section>

      <!-- what it gives back -->
      <section class="card" aria-labelledby="outputs-title">
        <h3 id="outputs-title" class="card-title">What it gives back</h3>
        <p class="hint">Anything you turn off is left out of what the model is asked for, and of the result. At least one stays on.</p>
        <div class="mt-4 grid gap-2">
          <label v-for="o in outputOptions" :key="o.value" class="option-card">
            <input v-model="llmSettings.outputs[o.value]" type="checkbox" :disabled="lastOutput(o.value)">
            <span class="font-medium">{{ o.label }}</span>
            <span class="hint w-full pl-5">{{ o.hint }}</span>
          </label>
        </div>
      </section>

      <!-- your fields -->
      <section class="card" aria-labelledby="fields-title">
        <h3 id="fields-title" class="card-title" tabindex="-1">Your fields</h3>
        <p class="hint">
          Things to pull out of every page as JSON, like a price or a date. The model fills each one in, or leaves it empty when the page doesn't say.
          Any model can do this, but a small one leaves more fields empty or fills them in less well.
        </p>

        <p v-if="llmSettings.fields.length > RECOMMENDED_FIELDS" class="notice mt-4">
          You have more than the {{ RECOMMENDED_FIELDS }} fields we recommend. The model is asked for every field in every section,
          so runs get slower, long answers can be cut off, and small models leave more fields empty or fill them in wrong.
          A bigger model copes better.
        </p>

        <p v-if="!llmSettings.outputs.fields && llmSettings.fields.length" class="notice mt-4">
          Your fields is off in What it gives back, so the model won't fill these in.
        </p>

        <ul v-if="llmSettings.fields.length" class="row-list mt-4" aria-label="Your fields">
          <li v-for="f in llmSettings.fields" :key="f.key" class="py-3">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
              <div class="min-w-0 flex-1">
                <p class="flex flex-wrap items-center gap-2">
                  <code class="font-semibold break-all">{{ f.key }}</code>
                  <span class="pill pill-muted">{{ FIELD_TYPE_LABELS[f.type] }}</span>
                </p>
                <p class="hint mt-1 break-words">{{ f.description }}</p>
              </div>
              <div class="flex shrink-0 gap-2">
                <button :id="`edit-field-${f.key}`" type="button" class="btn-secondary btn-sm" :aria-label="`Edit ${f.key}`" @click="editField(f)">
                  Edit
                </button>
                <button :id="`remove-field-${f.key}`" type="button" class="btn-secondary btn-sm" :aria-label="`Remove ${f.key}`" @click="removeField(f)">
                  <Icon name="trash" />
                  Remove
                </button>
              </div>
            </div>
          </li>
        </ul>
        <p v-else class="mt-4 flex items-center gap-3 text-paragraph/70">
          <Icon name="sparkles" class="size-5 shrink-0" />
          No fields yet. Add one below.
        </p>

        <form
          v-if="editing || llmSettings.fields.length < MAX_FIELDS"
          class="mt-5 grid gap-4 border-t-2 border-corners pt-5"
          :aria-label="editing ? `Edit ${editing}` : 'Add a field'"
          @submit.prevent="saveField"
        >
          <div>
            <label for="field-key" class="field-label">Key</label>
            <input
              id="field-key"
              v-model="fieldKey"
              type="text"
              autocomplete="off"
              spellcheck="false"
              :maxlength="MAX_FIELD_KEY_LENGTH"
              class="input mt-2"
              placeholder="price"
              :aria-invalid="fieldKeyError ? 'true' : undefined"
              aria-describedby="field-key-hint"
              @input="fieldKeyError = ''"
            >
            <p v-if="fieldKeyError" id="field-key-hint" class="field-error mt-1">{{ fieldKeyError }}</p>
            <p v-else id="field-key-hint" class="hint mt-1">Its name in the JSON. Letters, digits, _ and -.</p>
          </div>

          <div>
            <label for="field-description" class="field-label">What to look for</label>
            <input
              id="field-description"
              v-model="fieldDescription"
              type="text"
              autocomplete="off"
              :maxlength="MAX_FIELD_DESCRIPTION_LENGTH"
              class="input mt-2"
              placeholder="The price of one stack, with its currency"
              :aria-invalid="fieldDescriptionError ? 'true' : undefined"
              aria-describedby="field-description-hint"
              @input="fieldDescriptionError = ''"
            >
            <p v-if="fieldDescriptionError" id="field-description-hint" class="field-error mt-1">{{ fieldDescriptionError }}</p>
            <p v-else id="field-description-hint" class="hint mt-1">Describe it in a few words. The model is told this, so don't write an example value.</p>
          </div>

          <div>
            <span id="field-type-label" class="field-label">Type</span>
            <div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-labelledby="field-type-label">
              <label v-for="t in FIELD_TYPES" :key="t" class="option-card">
                <input v-model="fieldType" type="radio" name="field-type" :value="t">
                {{ FIELD_TYPE_LABELS[t] }}
              </label>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button type="submit" class="btn btn-sm">
              <Icon :name="editing ? 'check' : 'plus'" />
              {{ editing ? "Save field" : "Add field" }}
            </button>
            <button v-if="editing" type="button" class="btn-secondary btn-sm" @click="clearFieldForm">Cancel</button>
            <span class="hint">
              {{ llmSettings.fields.length }} {{ llmSettings.fields.length === 1 ? "field" : "fields" }}. We recommend {{ RECOMMENDED_FIELDS }} or fewer.
            </span>
          </div>
        </form>
        <p v-else class="hint mt-4">You have {{ MAX_FIELDS }} fields, the most Tap takes. Remove one to add another.</p>

        <p class="sr-only" aria-live="polite">{{ fieldStatus }}</p>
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
