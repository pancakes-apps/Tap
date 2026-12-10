<script setup lang="ts">
import { ref } from "vue"
import { scrape, type ScrapeResult } from "./api"
import Icon from "./components/Icon.vue"
import ScrapeForm from "./components/ScrapeForm.vue"
import PancakeLoader from "./components/PancakeLoader.vue"
import ScrapeResultView from "./components/ScrapeResultView.vue"

type Screen = "form" | "loading" | "result"

const screen = ref<Screen>("form")
const url = ref("")
const scrapedUrl = ref("")
const error = ref("")
const result = ref<ScrapeResult | null>(null)
let controller: AbortController | null = null
const year = new Date().getFullYear()

async function onSubmit() {
  error.value = ""
  scrapedUrl.value = url.value
  screen.value = "loading"
  controller = new AbortController()
  try {
    result.value = await scrape(url.value, controller.signal)
    screen.value = "result"
  } catch (err) {
    if (controller.signal.aborted) return
    error.value = err instanceof Error ? err.message : String(err)
    screen.value = "form"
  } finally {
    controller = null
  }
}

function onCancel() {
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
      <a href="https://github.com/pancakes-apps/Tap" target="_blank" rel="noopener" class="btn-secondary btn-sm py-2.5">
        <Icon name="github" />
        Star on GitHub
      </a>
    </header>

    <!-- minmax(0, 1fr): the column fits the screen instead of growing to the widest scraped line -->
    <main class="grid flex-1 grid-cols-[minmax(0,1fr)] place-items-center py-10">
      <!-- the start screen hangs from the top; the others sit in the middle -->
      <div class="w-full max-w-5xl data-[screen=form]:-mt-10 data-[screen=form]:self-start" :data-screen="screen">
        <Transition name="screen" mode="out-in">
          <ScrapeForm v-if="screen === 'form'" v-model="url" :error="error" @submit="onSubmit" />
          <PancakeLoader v-else-if="screen === 'loading'" :url="scrapedUrl" @cancel="onCancel" />
          <ScrapeResultView v-else-if="result" :result="result" :url="scrapedUrl" @back="screen = 'form'" />
        </Transition>
      </div>
    </main>

    <!-- same footer as the other Pancakes apps (e.g. Sunny Side Up) -->
    <footer class="text-center text-sm text-paragraph/70">
      Made with ❤️ by
      <a href="https://usepancakes.com" target="_blank" rel="noopener" class="rounded underline underline-offset-4 hover:text-paragraph">Pancakes</a>
      <span class="mx-2" aria-hidden="true">|</span>
      © {{ year }}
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
