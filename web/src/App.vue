<script setup lang="ts">
import { ref } from "vue"
import { scrape, type ScrapeResult } from "./api"
import ScrapeForm from "./components/ScrapeForm.vue"
import PancakeLoader from "./components/PancakeLoader.vue"
import ScrapeResultView from "./components/ScrapeResultView.vue"

type Screen = "form" | "loading" | "result"

const screen = ref<Screen>("form")
const url = ref("")
const error = ref("")
const result = ref<ScrapeResult | null>(null)

async function onSubmit() {
  error.value = ""
  screen.value = "loading"
  try {
    result.value = await scrape(url.value)
    screen.value = "result"
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
    screen.value = "form"
  }
}
</script>

<template>
  <header class="flex items-center justify-between">
    <div class="flex items-center">
      <img src="/assets/tap-transparent.png" alt="tap-logo" class="w-12 h-12">
      <h1 class="text-2xl">Tap</h1>
    </div>
    <a href="https://github.com/pancakes-apps/Tap" target="_blank" class="text-black/50 hover:text-black cursor-pointer">GitHub</a>
  </header>

  <main class="w-full min-h-[84dvh] grid place-items-center">
    <div class="max-w-5xl">
      <ScrapeForm v-if="screen === 'form'" v-model="url" :error="error" @submit="onSubmit" />
      <PancakeLoader v-else-if="screen === 'loading'" />
      <ScrapeResultView v-else-if="result" :result="result" @back="screen = 'form'" />
    </div>
  </main>

  <footer class="w-full">
    <p class="text-center text-black/70">Made with ❤️ by Pancakes</p>
  </footer>
</template>
