<script setup lang="ts">
import { onMounted, useTemplateRef } from "vue"
import Icon, { type IconName } from "./Icon.vue"
import PancakeStack from "./PancakeStack.vue"

defineProps<{ error: string }>()
const emit = defineEmits<{ submit: [] }>()
const url = defineModel<string>({ required: true })

const input = useTemplateRef("input")
onMounted(() => input.value?.focus())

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
  {
    icon: "monitor",
    title: "Runs on your own machine",
    text: "Tap opens pages in a browser on your computer, so what you scrape never passes through anyone else's server.",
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
  {
    icon: "file",
    title: "Copy it or save it as a .md file",
    text: "Copy the Markdown or HTML in one click, or download it, ready for your notes, docs or an AI prompt.",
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
          </p>

          <form class="mt-8 flex max-w-2xl flex-col gap-3 sm:flex-row" @submit.prevent="emit('submit')">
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
            <button type="submit" class="btn-secondary btn-lg">
              Scrape page
              <Icon name="arrow-right" />
            </button>
          </form>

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
