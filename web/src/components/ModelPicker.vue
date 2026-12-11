<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from "vue"
import { storeToRefs } from "pinia"
import Icon from "./Icon.vue"
import { listModels, lookupModel } from "../api"
import { formatBytes, quantLabel } from "../format"
import { useSettingsStore } from "../stores/settings"
import {
  EXAMPLE_MODEL,
  shortModelName,
  type DeviceMemory,
  type Fit,
  type InstalledModel,
  type ModelLookup,
} from "../../../shared/model-lookup"

// The LLM Assisted panel: pick a model and a size, then "Use this model" makes it the active one.
// Nothing changes the active model (settings.llm) until then.

const emit = defineEmits<{ hide: []; use: []; off: []; settings: [] }>()

const TOKENS_URL = "https://huggingface.co/settings/tokens"

const { llm, hfToken } = storeToRefs(useSettingsStore())

// Models already on this computer, newest first, from GET /llm/models.
const installed = ref<InstalledModel[]>([])
/** Each model once, for the name field's suggestions. */
const usedNames = computed(() => [...new Set(installed.value.map((m) => m.model))])

const name = ref(llm.value.model)
const result = ref<ModelLookup | null>(null)
/** The size picked in the panel; it becomes the active one on "Use this model". */
const draftQuant = ref("")
const error = ref("")
const useError = ref("")
const loading = ref(false)
/** The name the shown result (or error) belongs to. */
const shownFor = ref("")
let controller: AbortController | null = null
/** The lookup under way, so a second ask for the same name can wait for it. */
let inFlight: Promise<void> = Promise.resolve()

// Looks the model up when the field is submitted or left, never per keystroke.
function lookup(preferredQuant = ""): Promise<void> {
  const wanted = name.value.trim()
  // Enter fires both change and submit; and leaving an unchanged field shouldn't ask again.
  if (wanted && wanted === shownFor.value && (loading.value || result.value)) return inFlight
  return (inFlight = runLookup(preferredQuant))
}

async function runLookup(preferredQuant: string) {
  const wanted = name.value.trim()
  name.value = wanted
  useError.value = ""
  if (!wanted) {
    controller?.abort()
    loading.value = false
    result.value = null
    error.value = ""
    shownFor.value = ""
    draftQuant.value = ""
    return
  }
  controller?.abort()
  const mine = (controller = new AbortController())
  shownFor.value = wanted
  loading.value = true
  error.value = ""
  try {
    const found = await lookupModel(wanted, mine.signal)
    result.value = found
    const saved = wanted === llm.value.model ? llm.value.quantFile : ""
    draftQuant.value = pickQuant(found, preferredQuant || saved)
  } catch (err) {
    if (mine.signal.aborted) return
    result.value = null
    draftQuant.value = ""
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    if (controller === mine) {
      loading.value = false
      controller = null
    }
  }
}

/** Keeps the wanted size if this model has it and it fits; otherwise the suggested one, if that fits. */
function pickQuant(found: ModelLookup, wanted: string): string {
  const usable = (file: string) => found.quants.some((q) => q.file === file && q.fit !== "too-big")
  if (wanted && usable(wanted)) return wanted
  if (found.suggestedQuant && usable(found.suggestedQuant)) return found.suggestedQuant
  return ""
}

function tryExample() {
  name.value = EXAMPLE_MODEL
  lookup()
}

async function pickInstalled(m: InstalledModel) {
  name.value = m.model
  await lookup(m.file)
  // the model may already have been shown, with another of its sizes picked
  if (result.value && shownFor.value === m.model && result.value.quants.some((q) => q.file === m.file && q.fit !== "too-big")) {
    draftQuant.value = m.file
  }
}

// A double-click on one of your models uses it straight away.
async function useInstalled(m: InstalledModel) {
  await pickInstalled(m)
  use()
}

const addOpen = ref(false)
const showLookup = computed(() => installed.value.length === 0 || addOpen.value)

function use() {
  if (!result.value || !draftQuant.value || loading.value) {
    useError.value = "Look up a model and pick a size first."
    return
  }
  llm.value.model = shownFor.value
  llm.value.quantFile = draftQuant.value
  llm.value.enabled = true
  emit("use")
}

const listController = new AbortController()
onMounted(async () => {
  if (name.value) lookup()
  installed.value = await listModels(listController.signal)
})
onBeforeUnmount(() => {
  controller?.abort()
  listController.abort()
})

// The info tip by the title: shows on hover, and a click pins it open until a click elsewhere or Esc.
const tipHover = ref(false)
const tipPinned = ref(false)
const tipOpen = computed(() => tipHover.value || tipPinned.value)
const tip = useTemplateRef("tip")

function closeTip() {
  tipPinned.value = false
  tipHover.value = false
}

function onPressOutsideTip(event: PointerEvent) {
  if (tipPinned.value && !tip.value?.contains(event.target as Node)) closeTip()
}
onMounted(() => document.addEventListener("pointerdown", onPressOutsideTip))
onBeforeUnmount(() => document.removeEventListener("pointerdown", onPressOutsideTip))

// Esc closes the tip first, then the panel.
function onEscape() {
  if (tipOpen.value) closeTip()
  else emit("hide")
}

// Smallest first; sizes Hugging Face didn't give go last.
const quants = computed(() =>
  [...(result.value?.quants ?? [])].sort((a, b) => (a.size ?? Infinity) - (b.size ?? Infinity)),
)
const nothingFits = computed(() => quants.value.length > 0 && quants.value.every((q) => q.fit === "too-big"))
const needsToken = computed(() => result.value?.gated && !result.value.tokenConfigured)

const fitPills: Record<Fit, { label: string; tone: string }> = {
  gpu: { label: "Fits your GPU", tone: "pill-ok" },
  cpu: { label: "CPU only, slower", tone: "pill-warn" },
  "too-big": { label: "Too big", tone: "pill-danger" },
  unknown: { label: "Size unknown", tone: "pill-muted" },
}

const GPU_NAMES: Record<string, string> = { metal: "Apple GPU (Metal)", cuda: "NVIDIA GPU (CUDA)", vulkan: "GPU (Vulkan)" }
function describeDevice(d: DeviceMemory): string {
  if (d.cannotRunModels) return "Tap can't run models here: its model runtime didn't start (the server log says why)."
  const ram = `${formatBytes(d.ramFree)} of memory free`
  if (!d.gpu) return `No GPU found, ${ram}.`
  return `${GPU_NAMES[d.gpu] ?? `GPU (${d.gpu})`} with ${formatBytes(d.vramFree)} free, ${ram}.`
}
</script>

<template>
  <div
    class="float-card scroll-pane"
    role="dialog"
    aria-modal="false"
    aria-labelledby="llm-panel-title"
    @keydown.esc.stop="onEscape"
  >
    <!-- relative: the info tip hangs from this row, so it always fits in the panel -->
    <div class="relative flex items-start justify-between gap-3">
      <div>
        <div class="flex items-center gap-1.5">
          <h3 id="llm-panel-title" tabindex="-1" class="card-title flex items-center gap-2 whitespace-nowrap">
            <!-- not on phones: the row needs the room, and the sparkles button is right above -->
            <Icon name="sparkles" class="hidden size-5 sm:inline-block" />
            LLM Assisted
          </h3>
          <div ref="tip" @mouseenter="tipHover = true" @mouseleave="tipHover = false">
            <button
              type="button"
              class="grid size-7 cursor-pointer place-items-center rounded-full text-paragraph/70 hover:text-paragraph"
              aria-label="About LLM Assisted on this computer"
              :aria-expanded="tipOpen"
              aria-controls="llm-tip"
              @click="tipPinned = !tipPinned"
            >
              <Icon name="info" class="size-5" />
            </button>
            <Transition name="reveal">
              <div v-show="tipOpen" id="llm-tip" role="tooltip" class="tip absolute inset-x-0 top-full z-30 mt-1 sm:right-auto sm:w-80">
                <p class="flex items-start gap-2">
                  <Icon name="monitor" class="mt-0.5 size-4" />
                  <span v-if="result">This computer: {{ describeDevice(result.device) }}</span>
                  <span v-else>Look up a model to see how it fits this computer.</span>
                </p>
                <p class="mt-2 flex items-start gap-2">
                  <Icon name="download" class="mt-0.5 size-4" />
                  Downloads once (often a few GB) and runs on this computer. Long pages can take a few minutes.
                </p>
              </div>
            </Transition>
          </div>
        </div>
        <p class="hint">Pick the model that reads the page.</p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <button type="button" class="btn-secondary btn-sm" aria-label="LLM settings" title="LLM settings" @click="emit('settings')">
          <Icon name="settings" />
        </button>
        <button v-if="llm.enabled" type="button" class="btn-secondary btn-sm" @click="emit('off')">
          Turn off
        </button>
        <button type="button" class="btn-secondary btn-sm" aria-label="Hide the model panel" @click="emit('hide')">
          <Icon name="x" />
        </button>
      </div>
    </div>

    <!-- models on this computer (ticket 03 fills the list) -->
    <fieldset v-if="installed.length" class="mt-5">
      <legend class="field-label">Your models</legend>
      <p class="hint -mt-1 mb-3">Double-click one to use it.</p>
      <div class="grid gap-2">
        <label v-for="m in installed" :key="`${m.model}/${m.file}`" class="option-card select-none" @dblclick="useInstalled(m)">
          <input
            type="radio"
            name="installed-model"
            :checked="m.model === shownFor && m.file === draftQuant"
            @change="pickInstalled(m)"
          >
          <span class="font-semibold">{{ shortModelName(m.model) }}</span>
          <span class="hint">{{ quantLabel(m) }} · {{ formatBytes(m.size) }}</span>
        </label>
      </div>
      <button v-if="!addOpen" type="button" class="btn-secondary btn-sm mt-3" @click="addOpen = true">
        <Icon name="plus" />
        Add a model from Hugging Face
      </button>
    </fieldset>

    <Transition name="reveal">
    <div v-if="showLookup">
      <form class="mt-5" @submit.prevent="lookup()">
        <label for="model-name" class="field-label">Hugging Face model</label>
        <div class="flex gap-2">
          <input
            id="model-name"
            v-model="name"
            type="text"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            maxlength="200"
            class="input"
            :placeholder="EXAMPLE_MODEL"
            :aria-invalid="error ? 'true' : undefined"
            aria-describedby="model-hint"
            :list="usedNames.length ? 'used-models' : undefined"
            @change="lookup()"
          >
          <!-- models used before, suggested as you type -->
          <datalist v-if="usedNames.length" id="used-models">
            <option v-for="n in usedNames" :key="n" :value="n" />
          </datalist>
          <button type="submit" class="btn-secondary shrink-0" :disabled="loading">
            {{ loading ? "Looking up…" : "Look up" }}
          </button>
        </div>
      </form>
      <p v-if="error" id="model-hint" :key="error" class="field-error mt-2 flex animate-shake items-start gap-1.5" role="alert">
        <Icon name="alert" class="mt-0.5" />
        {{ error }}
      </p>
      <div v-else id="model-hint" class="hint mt-2 flex flex-wrap items-center gap-2">
        Only GGUF models work. For example:
        <button type="button" class="chip" @click="tryExample">{{ EXAMPLE_MODEL }}</button>
      </div>
    </div>
    </Transition>

    <Transition name="reveal">
      <p v-if="loading" class="hint mt-6 flex items-center gap-1.5" role="status">
        <Icon name="refresh" class="size-4 animate-spin" />
        Looking up {{ shownFor }}…
      </p>
    </Transition>

    <Transition name="reveal">
    <div v-if="result && !loading" :key="shownFor" class="mt-6" aria-live="polite">
      <fieldset>
        <legend class="field-label">Size</legend>
        <p class="hint">Bigger sizes give better answers, but they're slower and take more disk space.</p>
        <div class="mt-3 grid gap-2 sm:grid-cols-2">
          <label v-for="q in quants" :key="q.file" class="option-card" :title="q.file">
            <input v-model="draftQuant" type="radio" name="quant" :value="q.file" :disabled="q.fit === 'too-big'">
            <span class="font-semibold break-all">{{ quantLabel(q) }}</span>
            <span v-if="q.size" class="hint">{{ formatBytes(q.size) }}</span>
            <span class="flex w-full flex-wrap gap-1 pl-5">
              <span class="pill" :class="fitPills[q.fit].tone">{{ fitPills[q.fit].label }}</span>
              <span v-if="q.downloaded" class="pill pill-new">
                <Icon name="check" class="size-3.5" />
                Downloaded
              </span>
              <span v-if="q.file === result.suggestedQuant && q.fit !== 'too-big'" class="pill pill-accent">Suggested</span>
            </span>
          </label>
        </div>
      </fieldset>
      <p v-if="nothingFits" class="field-error mt-3 flex items-start gap-1.5">
        <Icon name="alert" class="mt-0.5" />
        <span v-if="result?.device.cannotRunModels">Tap can't run models on this computer: its model runtime didn't start. Normal scraping still works.</span>
        <span v-else>None of these sizes fits in this computer's memory. Try a smaller model.</span>
      </p>

      <Transition name="reveal" mode="out-in">
      <div v-if="needsToken" class="mt-6">
        <label for="hf-token" class="field-label">Hugging Face token</label>
        <input
          id="hf-token"
          v-model="hfToken"
          type="password"
          autocomplete="off"
          spellcheck="false"
          class="input"
          placeholder="hf_…"
          aria-describedby="hf-token-hint"
        >
        <p id="hf-token-hint" class="hint mt-1">
          This model is gated: accept its licence on Hugging Face, then paste a
          <a :href="TOKENS_URL" target="_blank" rel="noopener" class="text-link">token from your account</a>.
          It's used for this run only and never saved in this browser.
        </p>
      </div>
      <p v-else-if="result.gated" class="hint mt-4 flex items-start gap-1.5">
        <Icon name="lock" class="mt-0.5 size-4" />
        This model is gated. Tap will use the Hugging Face token from its config.
      </p>
      </Transition>
    </div>
    </Transition>

    <div class="mt-6 border-t-2 border-corners pt-4">
      <p v-if="useError" :key="useError" class="field-error mb-3 flex animate-shake items-start gap-1.5" role="alert">
        <Icon name="alert" class="mt-0.5" />
        {{ useError }}
      </p>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="btn-secondary ml-auto" @click="emit('hide')">Hide</button>
        <button type="button" class="btn px-5" @click="use">
          <Icon name="check" />
          Use this model
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* what a lookup brings in (sizes, the token field, the add form) rises into place */
.reveal-enter-active {
    transition: opacity 240ms ease-out, transform 360ms var(--ease-bounce);
}

.reveal-leave-active {
    transition: opacity 120ms ease-in;
}

.reveal-enter-from {
    opacity: 0;
    transform: translateY(8px);
}

.reveal-leave-to {
    opacity: 0;
}
</style>
