<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue"
import { storeToRefs } from "pinia"
import Icon, { type IconName } from "./Icon.vue"
import { useOnboardingStore } from "../stores/onboarding"
import { HISTORY_LIMIT } from "../stores/history"

// The first-run tour, after the one in Sunny Side Up: a few steps with a screenshot
// each, a step about where your data lives, then a short welcome moment.

const REPO_URL = "https://github.com/pancakes-apps/Tap"
const SITE_URL = "https://usepancakes.com"

type Step = {
  title: string
  image?: { src: string; alt: string; kind: "wide" | "card" }
  points?: string[]
  icon?: IconName
}

const steps: Step[] = [
  {
    title: "Tap",
    image: { src: "/onboarding/home.jpg", alt: "Tap's start screen: a Maple band with the link field, and the pancake stack", kind: "wide" },
  },
  {
    title: "Scrape any page",
    image: { src: "/onboarding/scrape.jpg", alt: "The link field with a web address in it, and the Scrape button", kind: "card" },
    points: [
      "Paste a link and press Scrape, or Enter. Tap opens the page in a browser on your computer and reads it.",
      "Not sure what to try? Pick one of the examples under the field.",
      "Changed your mind? Cancel stops it while it's cooking.",
    ],
  },
  {
    title: "Copy it or save it",
    image: { src: "/onboarding/result.jpg", alt: "A scraped page as Markdown, with Copy and Download buttons", kind: "card" },
    points: [
      "Switch between the clean Markdown and the cleaned-up HTML.",
      "Copy it in one click, or download it as a .md or .html file.",
      "Scrape another page takes you back to the start.",
    ],
  },
  {
    title: "Scrape it your way",
    image: { src: "/onboarding/settings.jpg", alt: "Settings, with the Scraping and LLM Assisted switch and options for when a page counts as loaded", kind: "card" },
    points: [
      "Open Settings at the top. Scraping chooses when a page has loaded, which tags to strip and how the Markdown looks.",
      "LLM Assisted tunes how the model runs and what it gives back.",
      "Changes save as you go, and each part has its own reset.",
    ],
  },
  {
    title: "Pick up where you left off",
    image: { src: "/onboarding/history.jpg", alt: "The History panel with three recently scraped links", kind: "card" },
    points: [
      `History at the top keeps your last ${HISTORY_LIMIT} links, newest first.`,
      "Scrape a link again in one click, or forget the ones you don't need.",
      "Only the links are kept, never the pages you scraped.",
    ],
  },
  {
    title: "Let a local model read it",
    image: { src: "/onboarding/llm.jpg", alt: "The LLM Assisted panel under the link field, with a model and its sizes", kind: "card" },
    points: [
      "Optional, and off until you pick a model: press the sparkles button by Scrape and choose one from Hugging Face.",
      "It downloads once (often a few GB) and runs on this computer. Long pages can take a few minutes.",
      "Results then get Analysis and Facts tabs, with a summary, key points and what the page states.",
    ],
  },
  {
    title: "Ask for exactly what you need",
    image: { src: "/onboarding/fields.jpg", alt: "Your fields in Settings: price, opening hours, vegan and toppings, each with a type", kind: "card" },
    points: [
      "In Settings, under LLM Assisted, add a field: a key like price, what to look for and a type.",
      "The model fills it in for every page, or leaves it empty when the page doesn't say.",
      "Copy or download them as JSON or CSV from the Your fields tab.",
    ],
  },
  {
    title: "Your data stays with you",
    icon: "shield",
    points: [
      "Tap runs on your own machine, and so do its models: no page goes to an AI service. Your settings and your list of links are saved only in this browser, on this device.",
      "Tap never opens local or private addresses, like your router or localhost, even when a page tries to redirect there.",
      "Every page opens in Chrome's sandbox, a locked box that keeps it away from your files. It's always on, unless you turn it off in Tap's config.",
    ],
  },
]

const RISKS = [
  "clear your browser data or this site's data",
  "use a private or incognito window (it forgets everything when you close it)",
]

const onboarding = useOnboardingStore()
const { isOpen } = storeToRefs(onboarding)

const step = ref(0)
const direction = ref<1 | -1>(1)
const phase = ref<"tour" | "welcome">("tour")
// The dialog's own look. It turns to "welcome" only once the panel has left,
// so the panel never shrinks away inside an already-orange screen.
const look = ref<"tour" | "welcome">("tour")
// A new number each time the tour opens: the content is rebuilt from step 1,
// with nothing left over from the last time to animate.
const session = ref(0)
const isLast = computed(() => step.value === steps.length - 1)
const current = computed(() => steps[step.value]!)

function goTo(index: number) {
  if (index < 0 || index >= steps.length || index === step.value) return
  direction.value = index > step.value ? 1 : -1
  step.value = index
}

function next() {
  if (isLast.value) startWelcome()
  else goTo(step.value + 1)
}

function back() {
  goTo(step.value - 1)
}

// the closing moment: the logo, a burst of Maple light, a hello, then the app
let welcomeTimer: ReturnType<typeof setTimeout> | undefined
function startWelcome() {
  phase.value = "welcome"
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  welcomeTimer = setTimeout(done, reduce ? 900 : 2400)
}

function done() {
  clearTimeout(welcomeTimer)
  onboarding.finish()
}

// a modal <dialog>: the browser keeps focus inside and blocks the page behind
const dialog = useTemplateRef("dialog")
const primaryButton = useTemplateRef("primaryButton")

watch(isOpen, async (openNow) => {
  if (openNow) {
    clearTimeout(welcomeTimer)
    step.value = 0
    direction.value = 1
    phase.value = "tour"
    look.value = "tour"
    session.value++
    await nextTick() // render the fresh content before the dialog shows
    if (!dialog.value?.open) dialog.value?.showModal()
    await nextTick()
    primaryButton.value?.focus()
  } else {
    clearTimeout(welcomeTimer)
    if (dialog.value?.open) dialog.value.close()
  }
})

watch(step, async () => {
  await nextTick()
  primaryButton.value?.focus({ preventScroll: true })
})

// Esc skips the tour, or ends the welcome moment
function onCancel(event: Event) {
  event.preventDefault()
  if (phase.value === "welcome") done()
  else onboarding.finish()
}

function onKeydown(event: KeyboardEvent) {
  if (phase.value === "welcome") {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      done()
    }
    return
  }
  if (event.key === "ArrowRight") next()
  else if (event.key === "ArrowLeft") back()
}

onMounted(() => {
  // warm the cache so screenshots don't pop in between steps
  steps.forEach((s) => s.image && (new Image().src = s.image.src))
  if (!onboarding.seenAt) onboarding.open()
})

onBeforeUnmount(() => clearTimeout(welcomeTimer))
</script>

<template>
  <dialog
    ref="dialog"
    class="tour"
    :data-phase="look"
    aria-labelledby="tour-title"
    @cancel="onCancel"
    @close="isOpen && onboarding.finish()"
    @keydown="onKeydown"
  >
    <div :key="session" class="flex min-h-0 flex-1 flex-col">
    <Transition name="tour-panel" mode="out-in" @before-enter="look = phase">
      <!-- ============ the tour ============ -->
      <div v-if="phase === 'tour'" class="tour-card">
        <!-- top bar -->
        <div class="flex items-center justify-between px-6 pt-5">
          <p class="text-sm text-paragraph/70 tabular-nums" aria-live="polite">{{ step + 1 }} of {{ steps.length }}</p>
          <button v-if="!isLast" type="button" class="btn-secondary btn-sm" @click="onboarding.finish()">Skip tour</button>
        </div>

        <!-- step content -->
        <div class="relative flex-1 overflow-x-hidden overflow-y-auto px-6 pt-4 pb-4 sm:px-8">
          <Transition :name="direction === 1 ? 'step-next' : 'step-prev'" mode="out-in">
            <div :key="step" class="flex min-h-full flex-col">
              <!-- welcome -->
              <template v-if="step === 0">
                <div class="flex flex-col items-center text-center">
                  <img src="/assets/tap-512.png" alt="" width="88" height="85" class="tour-logo size-20">
                  <h2 id="tour-title" class="display mt-3 text-4xl">Tap</h2>
                  <p class="mt-2 max-w-sm text-paragraph/80">
                    Paste a link and get the page back as clean Markdown, ready to copy or save.
                  </p>
                  <p class="mt-3 flex items-center gap-3 text-sm text-paragraph/70">
                    <span>by <a :href="SITE_URL" target="_blank" rel="noopener" class="rounded font-semibold text-paragraph underline-offset-4 hover:underline">Pancakes</a></span>
                    <span aria-hidden="true" class="text-paragraph/40">|</span>
                    <a :href="REPO_URL" target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 rounded text-paragraph underline-offset-4 hover:underline">
                      <Icon name="github" class="size-4" />
                      Open source on GitHub
                    </a>
                  </p>
                </div>
                <img :src="steps[0]!.image!.src" :alt="steps[0]!.image!.alt" width="1280" height="800" class="tour-shot mt-6" data-kind="wide">
              </template>

              <!-- your data -->
              <template v-else-if="isLast">
                <div class="flex flex-1 flex-col justify-center">
                  <span class="mx-auto grid size-16 place-items-center rounded-full bg-accent/25">
                    <Icon :name="current.icon!" class="size-8" />
                  </span>
                  <h2 id="tour-title" class="page-title mt-5 text-center text-3xl">{{ current.title }}</h2>
                  <p v-for="point in current.points" :key="point" class="mt-3 text-paragraph/80">{{ point }}</p>

                  <div class="notice mt-5">
                    <p class="font-semibold">Your settings and links are deleted if you:</p>
                    <ul class="mt-2 list-disc space-y-1 pl-5 marker:text-paragraph/60">
                      <li v-for="risk in RISKS" :key="risk">{{ risk }}</li>
                    </ul>
                  </div>

                  <p class="hint mt-4">You can take this tour again from the link at the bottom of the page.</p>
                </div>
              </template>

              <!-- feature steps -->
              <template v-else>
                <img v-if="current.image" :src="current.image.src" :alt="current.image.alt" class="tour-shot" :data-kind="current.image.kind">
                <h2 id="tour-title" class="page-title mt-6 text-3xl">{{ current.title }}</h2>
                <ul class="mt-3 space-y-2.5">
                  <li v-for="point in current.points" :key="point" class="flex gap-3 text-paragraph/80">
                    <span class="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent ring-1 ring-paragraph/70" aria-hidden="true" />
                    <span>{{ point }}</span>
                  </li>
                </ul>
              </template>
            </div>
          </Transition>
        </div>

        <!-- bottom bar: progress and navigation -->
        <div class="flex items-center justify-between gap-3 border-t-2 border-corners px-6 py-4 sm:px-8">
          <div class="flex items-center gap-1.5" role="group" aria-label="Tour steps">
            <button
              v-for="(s, index) in steps"
              :key="s.title"
              type="button"
              class="tour-dot"
              :aria-label="`Go to step ${index + 1}: ${s.title}`"
              :aria-current="index === step ? 'step' : undefined"
              @click="goTo(index)"
            />
          </div>
          <div class="flex items-center gap-2">
            <button v-if="step > 0" type="button" class="btn-secondary" @click="back">Back</button>
            <button ref="primaryButton" type="button" class="btn px-5" @click="next">
              {{ step === 0 ? "Show me around" : isLast ? "Start scraping" : "Next" }}
            </button>
          </div>
        </div>
      </div>

      <!-- ============ the welcome moment ============ -->
      <div
        v-else
        class="flex flex-1 cursor-pointer flex-col items-center justify-center px-6 text-center"
        role="status"
        aria-live="polite"
        @click="done"
      >
        <div class="relative grid place-items-center">
          <span class="welcome-glow absolute size-72 rounded-full" aria-hidden="true" />
          <span class="welcome-burst absolute size-40 rounded-full" aria-hidden="true" />
          <span class="welcome-burst welcome-burst-late absolute size-40 rounded-full" aria-hidden="true" />
          <img src="/assets/tap-512.png" alt="" width="144" height="139" class="welcome-logo relative size-32 sm:size-36">
        </div>
        <p class="welcome-text display mt-8 text-4xl sm:text-6xl">Welcome to Tap</p>
        <p class="welcome-sub mt-3 text-lg text-paragraph/80">Happy scraping.</p>
      </div>
    </Transition>
    </div>
  </dialog>
</template>

<style>
/* the panel steps aside for the welcome moment */
.tour-panel-leave-active {
    transition: transform 280ms ease-in, opacity 220ms ease-in;
}

.tour-panel-leave-to {
    opacity: 0;
    transform: scale(0.94);
}

/* steps slide in the direction you're going */
.step-next-enter-active,
.step-next-leave-active,
.step-prev-enter-active,
.step-prev-leave-active {
    transition: transform 360ms var(--ease-bounce), opacity 220ms ease;
}

.step-next-enter-from,
.step-prev-leave-to {
    opacity: 0;
    transform: translateX(32px);
}

.step-next-leave-to,
.step-prev-enter-from {
    opacity: 0;
    transform: translateX(-32px);
}

/* the logo on the first step settles in with a small bounce */
@keyframes tour-logo-settle {
    0% { opacity: 0; transform: scale(0.6) rotate(-14deg); }
    60% { opacity: 1; transform: scale(1.06) rotate(4deg); }
    100% { transform: scale(1) rotate(0); }
}

.tour-logo {
    animation: tour-logo-settle 800ms var(--ease-bounce) 250ms backwards;
}

/* the welcome moment: the logo pops in, light bursts out behind it, the words rise */
@keyframes welcome-pop {
    0% { opacity: 0; transform: scale(0.4) rotate(-18deg); }
    55% { opacity: 1; transform: scale(1.12) rotate(5deg); }
    75% { transform: scale(0.97) rotate(-2deg); }
    100% { transform: scale(1) rotate(0); }
}

@keyframes welcome-burst {
    0% { opacity: 0; transform: scale(0.4); }
    30% { opacity: 0.9; }
    100% { opacity: 0; transform: scale(3); }
}

@keyframes welcome-rise {
    from { opacity: 0; transform: translateY(16px); }
}

.welcome-logo {
    animation: welcome-pop 900ms var(--ease-bounce) backwards;
}

.welcome-burst {
    background: radial-gradient(circle, color-mix(in srgb, var(--color-surface) 70%, transparent), color-mix(in srgb, var(--color-background) 40%, transparent) 45%, transparent 70%);
    animation: welcome-burst 1400ms ease-out 200ms backwards;
    opacity: 0;
}

/* a soft light that stays under the logo, breathing once while the words come in */
@keyframes welcome-glow {
    0% { opacity: 0; transform: scale(0.5); }
    45% { opacity: 1; transform: scale(1.08); }
    100% { opacity: 0.85; transform: scale(1); }
}

.welcome-glow {
    background: radial-gradient(
        circle,
        var(--color-surface) 0%,
        color-mix(in srgb, var(--color-butter) 85%, transparent) 28%,
        color-mix(in srgb, var(--color-butter) 35%, transparent) 50%,
        transparent 70%
    );
    animation: welcome-glow 1600ms ease-out backwards;
    opacity: 0.85;
}

.welcome-burst-late {
    animation-delay: 550ms;
}

.welcome-text {
    animation: welcome-rise 700ms ease-out 450ms backwards;
}

.welcome-sub {
    animation: welcome-rise 700ms ease-out 650ms backwards;
}
</style>
