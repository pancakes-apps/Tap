<script setup lang="ts">
import { ref } from "vue"
import { cancelRun, scrape, scrapeWithAnalysis, type LlmRunChoice, type ScrapeResult } from "./api"
import Icon from "./components/Icon.vue"
import ScrapeForm from "./components/ScrapeForm.vue"
import PancakeLoader from "./components/PancakeLoader.vue"
import ScrapeResultView from "./components/ScrapeResultView.vue"
import SettingsView from "./components/SettingsView.vue"
import HistoryDrawer from "./components/HistoryDrawer.vue"
import OnboardingTour from "./components/OnboardingTour.vue"
import { useSettingsStore } from "./stores/settings"
import { useHistoryStore } from "./stores/history"
import { useOnboardingStore } from "./stores/onboarding"

type Screen = "form" | "loading" | "result" | "settings"

const settingsStore = useSettingsStore()
const history = useHistoryStore()
const onboarding = useOnboardingStore()

const screen = ref<Screen>("form")
const url = ref("")
const scrapedUrl = ref("")
const error = ref("")
const result = ref<ScrapeResult | null>(null)
const historyOpen = ref(false)
/** The model reading this scrape, when LLM Assisted mode is on; null for a normal scrape. */
const llmRun = ref<LlmRunChoice | null>(null)
let controller: AbortController | null = null
/** A cancelled LLM run still stopping on the server; the next scrape waits for it. */
let stopping: Promise<void> | null = null
const year = new Date().getFullYear()

/** The model and size to use, if LLM Assisted mode is on and has both. */
function llmChoice(): LlmRunChoice | null {
  const { enabled, model, quantFile } = settingsStore.llm
  if (!enabled || !model || !quantFile) return null
  return { model, file: quantFile, token: settingsStore.hfToken.trim() || undefined }
}

async function onSubmit() {
  error.value = ""
  scrapedUrl.value = url.value
  llmRun.value = llmChoice()
  screen.value = "loading"
  controller = new AbortController()
  const { signal } = controller
  try {
    await stopping
    result.value = llmRun.value
      ? await scrapeWithAnalysis(url.value, settingsStore.settings, llmRun.value, signal)
      : await scrape(url.value, settingsStore.settings, signal)
    history.add(scrapedUrl.value)
    screen.value = "result"
  } catch (err) {
    if (signal.aborted) return
    error.value = err instanceof Error ? err.message : String(err)
    screen.value = "form"
  } finally {
    if (controller?.signal === signal) controller = null
  }
}

function scrapeAgain(link: string) {
  url.value = link
  onSubmit()
}

function onCancel() {
  // An LLM run is stopped on the server too: mid-download, while loading or mid-analysis.
  if (llmRun.value) stopping = cancelRun().finally(() => (stopping = null))
  controller?.abort()
  screen.value = "form"
}
</script>

<template>
  <div class="flex min-h-dvh flex-col overflow-x-clip px-5 py-6 sm:px-8">
    <!-- on the start screen the header joins the syrup band below it -->
    <header
      class="-mx-5 -mt-6 flex items-center justify-between px-5 py-6 transition-colors duration-300 data-band:bg-accent sm:-mx-8 sm:px-8"
      :data-band="screen === 'form' || undefined"
    >
      <a href="/" class="flex items-center gap-1.5 rounded-xl" aria-label="Tap home">
        <img src="/assets/tap-transparent.png" alt="" class="size-11">
        <span class="text-2xl font-semibold tracking-brand">Tap</span>
      </a>
      <div class="flex items-center gap-2">
        <button
          v-if="screen !== 'loading'"
          type="button"
          class="btn-secondary btn-sm"
          :aria-pressed="screen === 'settings'"
          @click="screen = screen === 'settings' ? 'form' : 'settings'"
        >
          <Icon name="settings" />
          Settings
          <span v-if="!settingsStore.isDefault" class="size-2 rounded-full bg-paragraph" aria-hidden="true" />
          <span v-if="!settingsStore.isDefault" class="sr-only">(changed)</span>
        </button>
        <button
          v-if="screen !== 'loading'"
          type="button"
          class="btn-secondary btn-sm"
          aria-haspopup="dialog"
          @click="historyOpen = true"
        >
          <Icon name="history" />
          <span class="hidden sm:inline">History</span>
          <span class="sr-only sm:hidden">History</span>
        </button>
        <a href="https://github.com/pancakes-apps/Tap" target="_blank" rel="noopener" class="btn-secondary btn-sm">
          <Icon name="github" />
          <span class="hidden sm:inline">Star on GitHub</span>
          <span class="sr-only sm:hidden">Tap on GitHub</span>
        </a>
      </div>
    </header>

    <!-- minmax(0, 1fr): the column fits the screen instead of growing to the widest scraped line -->
    <main class="grid flex-1 grid-cols-[minmax(0,1fr)] place-items-center py-10">
      <!-- the start screen hangs from the top; the others sit in the middle -->
      <div class="w-full max-w-5xl data-[screen=form]:-mt-10 data-[screen=form]:self-start" :data-screen="screen">
        <Transition name="screen" mode="out-in">
          <ScrapeForm v-if="screen === 'form'" v-model="url" :error="error" @submit="onSubmit" />
          <PancakeLoader v-else-if="screen === 'loading'" :url="scrapedUrl" :llm="llmRun" @cancel="onCancel" />
          <SettingsView v-else-if="screen === 'settings'" @back="screen = 'form'" />
          <ScrapeResultView v-else-if="result" :result="result" :url="scrapedUrl" @back="screen = 'form'" />
        </Transition>
      </div>
    </main>

    <HistoryDrawer v-model:open="historyOpen" @scrape="scrapeAgain" />
    <OnboardingTour />

    <!-- same footer as the other Pancakes apps (e.g. Sunny Side Up) -->
    <footer class="text-center text-sm text-paragraph/70">
      Made with ❤️ by
      <a href="https://usepancakes.com" target="_blank" rel="noopener" class="text-link">Pancakes</a>
      <span class="mx-2" aria-hidden="true">|</span>
      © {{ year }}
      <span class="mx-2" aria-hidden="true">|</span>
      <button type="button" class="text-link" @click="onboarding.open()">Take the tour</button>
    </footer>
  </div>
</template>

<style>
.screen-enter-active {
    transition: opacity 260ms ease-out, transform 360ms var(--ease-bounce);
}

.screen-leave-active {
    transition: opacity 160ms ease-in, transform 160ms ease-in;
}

.screen-enter-from {
    opacity: 0;
    transform: translateY(16px) scale(0.98);
}

.screen-leave-to {
    opacity: 0;
    transform: translateY(-8px);
}
</style>
