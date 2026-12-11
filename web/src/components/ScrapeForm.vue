<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue"
import Icon, { type IconName } from "./Icon.vue"
import PancakeStack from "./PancakeStack.vue"
import ModelPicker from "./ModelPicker.vue"
import { useSettingsStore } from "../stores/settings"
import { shortModelName } from "../../../shared/model-lookup"

defineProps<{ error: string }>()
const emit = defineEmits<{ submit: []; settings: [] }>()
const url = defineModel<string>({ required: true })

const settings = useSettingsStore()

const input = useTemplateRef("input")
onMounted(() => input.value?.focus())

// LLM Assisted: the square button by Scrape opens the panel under the link field. The panel stays
// open until it's hidden; "Use this model" turns the mode on, "Turn off" in the panel turns it off.
const activeModel = computed(() =>
  settings.llm.enabled && settings.llm.model && settings.llm.quantFile ? shortModelName(settings.llm.model) : "",
)
// a mode left on without a model (an older saved choice) opens the panel to finish picking
const panelOpen = ref(settings.llm.enabled && !activeModel.value)
// the panel is built the first time it's needed, then kept, so a hidden panel keeps its lookup
const panelBuilt = ref(panelOpen.value || settings.llm.enabled)
const llmButton = useTemplateRef("llmButton")

async function togglePanel() {
  if (panelOpen.value) return hidePanel()
  panelBuilt.value = true
  panelOpen.value = true
  await nextTick()
  document.getElementById("llm-panel-title")?.focus()
}

function hidePanel(returnFocus = true) {
  panelOpen.value = false
  if (returnFocus) llmButton.value?.focus()
}

// A press anywhere outside the panel (or its button) hides it, and focus stays where the press put it.
const panel = useTemplateRef("panel")
function onPressOutside(event: PointerEvent) {
  const target = event.target as Node
  if (!panelOpen.value || panel.value?.contains(target) || llmButton.value?.contains(target)) return
  hidePanel(false)
}
onMounted(() => document.addEventListener("pointerdown", onPressOutside))
onBeforeUnmount(() => document.removeEventListener("pointerdown", onPressOutside))

function turnOff() {
  settings.llm.enabled = false
  hidePanel()
}

// The LLM Assisted button gives a small nudge when a model becomes active (not on load).
const nudge = ref(false)
watch(activeModel, (now, before) => {
  if (now && now !== before) nudge.value = true
})

const examples = [
  { label: "Wikipedia: Pancake", url: "https://en.wikipedia.org/wiki/Pancake" },
  { label: "Hacker News", url: "https://news.ycombinator.com" },
  { label: "example.com", url: "https://example.com" },
]

function tryExample(exampleUrl: string) {
  url.value = exampleUrl
  emit("submit")
}

// syrup drips under the band: where they hang (% from the left), how long they are, when they pour
const drips = [
  { left: 8, length: 48, delay: 0 },
  { left: 23, length: 86, delay: 120 },
  { left: 51, length: 34, delay: 60 },
  { left: 72, length: 68, delay: 180 },
  { left: 89, length: 42, delay: 90 },
]

const facts: { icon: IconName; title: string; text: string }[] = [
  // what you do with it
  {
    icon: "file",
    title: "Copy it or save it",
    text: "Copy the Markdown or HTML in one click, or download it, ready for your notes, docs or an AI prompt. Model results save as Markdown, JSON or CSV.",
  },
  {
    icon: "settings",
    title: "Scrape it your way",
    text: "Choose when a page counts as loaded, which tags to strip and how the Markdown looks. Your settings stay in this browser.",
  },
  {
    icon: "history",
    title: "Pick up where you left off",
    text: "Your last 20 links wait in History, ready to scrape again. Only the links are saved, never the pages.",
  },
  // the optional extra
  {
    icon: "sparkles",
    title: "Let a local model read it",
    text: "A model from Hugging Face reads the page for you: a summary, key points and the facts it found. No AI service, no API key, and off until you turn it on.",
  },
  {
    icon: "braces",
    title: "Ask for exactly what you need",
    text: "Add your own fields, like a price or opening hours, and get them back as JSON or CSV. A field the page doesn't have stays empty, never made up.",
  },
  {
    icon: "download",
    title: "Knows what your computer can run",
    text: "A model is often a few GB, downloaded once. Tap shows which sizes fit your GPU or memory before you download, and Settings shows what's on your disk.",
  },
  // why you can trust it
  {
    icon: "monitor",
    title: "Runs on your own machine",
    text: "Tap opens pages in a browser on your computer, and its models run here too, so what you scrape never passes through anyone else's server.",
  },
  {
    icon: "shield",
    title: "Never opens local or private addresses",
    text: "Links to localhost, your router or your home network are turned away, even when a page tries to redirect there.",
  },
  {
    icon: "lock",
    title: "Every page opens in a sandbox",
    text: "Chrome keeps each page in a locked box, so even a page that breaks the browser can't reach your files.",
  },
]
</script>

<template>
  <section>
    <div class="band">
      <div class="px-5 sm:px-8"><div class="mx-auto grid max-w-5xl items-center gap-8 pt-10 pb-12 md:grid-cols-[minmax(0,1fr)_auto] md:pt-14 md:pb-16">
        <div>
          <h2 class="display text-4xl sm:text-6xl">Pour in a link.<br>Get clean Markdown.</h2>
          <p class="mt-4 max-w-lg text-lg text-paragraph/80">
            Tap reads the page, scrapes off the scripts, styles and clutter, and hands back the text.
            Want more? Press the sparkles button <Icon name="sparkles" class="inline-block size-5 align-[-0.2em]" /> and a model on your computer reads it for you.
          </p>

          <div class="relative mt-8 max-w-2xl">
          <form class="flex flex-col gap-3 sm:flex-row" @submit.prevent="emit('submit')">
            <label for="link" class="sr-only">Web page link</label>
            <div class="relative flex-1">
              <Icon name="link" class="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-paragraph/60" />
              <input
                id="link"
                ref="input"
                v-model="url"
                type="url"
                name="link"
                required
                :aria-invalid="error ? 'true' : undefined"
                aria-describedby="link-error"
                class="input h-full py-3.5 pl-11 text-lg"
                placeholder="https://example.com"
              >
            </div>
            <div class="flex gap-3">
            <button type="submit" class="btn-secondary btn-lg flex-1">
              Scrape
              <Icon name="arrow-right" />
            </button>
            <button
              ref="llmButton"
              type="button"
              class="btn-secondary btn-lg btn-square"
              :data-llm="activeModel ? (nudge ? 'new' : 'on') : undefined"
              :aria-pressed="!!activeModel"
              aria-haspopup="dialog"
              :aria-expanded="panelOpen"
              aria-label="LLM Assisted"
              :title="activeModel ? `LLM Assisted: ${activeModel}` : 'LLM Assisted'"
              @click="togglePanel"
              @animationend="nudge = false"
            >
              <Icon name="sparkles" />
            </button>
            </div>
          </form>

          <!-- the model that will read the page, under the field -->
          <Transition name="label" mode="out-in">
            <p v-if="activeModel" :key="activeModel" class="mt-2 flex items-center gap-1.5 text-sm text-paragraph/80">
              <Icon name="sparkles" class="size-4" />
              LLM Assisted with {{ activeModel }}
            </p>
          </Transition>

          <!-- the LLM Assisted panel floats under the link field -->
          <Transition name="float">
            <div
              v-if="panelBuilt"
              v-show="panelOpen"
              ref="panel"
              class="absolute top-full left-0 z-20 mt-3 w-[min(46rem,calc(100vw-2.5rem))] origin-top sm:w-[min(46rem,calc(100vw-4rem))]"
            >
              <ModelPicker @hide="hidePanel" @use="hidePanel" @off="turnOff" @settings="hidePanel(false); emit('settings')" />
            </div>
          </Transition>
          </div>

          <p
            v-if="error"
            id="link-error"
            :key="error"
            class="field-error mt-3 flex animate-shake items-center gap-1.5"
            role="alert"
          >
            <Icon name="alert" />
            {{ error }}
          </p>

          <div class="mt-5 flex flex-wrap items-center gap-2">
            <span class="text-sm text-paragraph/80">Try one:</span>
            <button v-for="ex in examples" :key="ex.url" type="button" class="chip" @click="tryExample(ex.url)">
              <Icon name="globe" class="size-4 text-paragraph/60" />
              {{ ex.label }}
            </button>
          </div>
        </div>

        <PancakeStack class="hidden w-56 md:block lg:w-64" />
      </div>
      </div>

      <svg
        v-for="d in drips"
        :key="d.left"
        class="band-drip w-7 sm:w-12"
        :style="{ left: `${d.left}%`, animationDelay: `${d.delay}ms` }"
        :viewBox="`0 0 40 ${d.length}`"
        aria-hidden="true"
      >
        <path :d="`M0 0C10 0 12 6 12 14V${d.length - 8}A8 8 0 0 0 28 ${d.length - 8}V14C28 6 30 0 40 0Z`" />
      </svg>
    </div>

    <ul class="flex flex-wrap justify-center gap-6 pt-24 md:pt-28">
      <li v-for="f in facts" :key="f.title" class="ticket w-full sm:w-[calc((100%-1.5rem)/2)] lg:w-[calc((100%-3rem)/3)]">
        <span class="grid size-10 place-items-center rounded-full bg-accent/25">
          <Icon :name="f.icon" class="size-5" />
        </span>
        <h3 class="mt-3 font-semibold sm:min-h-12">{{ f.title }}</h3>
        <div class="ticket-tear" aria-hidden="true" />
        <p class="text-sm text-paragraph/70">{{ f.text }}</p>
      </li>
    </ul>
  </section>
</template>

<style scoped>
/* the LLM panel drops in from under the link field, and lifts away when hidden */
.float-enter-active {
    transition: opacity 220ms ease-out, transform 380ms var(--ease-bounce);
}

.float-leave-active {
    transition: opacity 160ms ease-in, transform 160ms ease-in;
}

.float-enter-from {
    opacity: 0;
    transform: translateY(-10px) scale(0.97);
}

.float-leave-to {
    opacity: 0;
    transform: translateY(-6px) scale(0.98);
}

/* the model line under the field fades through when the model changes */
.label-enter-active {
    transition: opacity 200ms ease-out, transform 260ms var(--ease-bounce);
}

.label-leave-active {
    transition: opacity 120ms ease-in, transform 120ms ease-in;
}

.label-enter-from {
    opacity: 0;
    transform: translateY(6px);
}

.label-leave-to {
    opacity: 0;
    transform: translateY(-4px);
}
</style>
