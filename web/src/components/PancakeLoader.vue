<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue"
import Icon from "./Icon.vue"

const props = defineProps<{ url: string }>()
const emit = defineEmits<{ cancel: [] }>()

const host = computed(() => {
  try {
    return new URL(props.url).host
  } catch {
    return props.url
  }
})

// The scraper's real steps, in order. The last one stays until the result arrives.
const steps = ["Opening the page", "Waiting for it to finish loading", "Scraping off scripts and styles", "Turning it into Markdown"]
const step = ref(0)
const timer = setInterval(() => {
  if (step.value < steps.length - 1) step.value++
}, 2200)
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <section class="flex flex-col items-center text-center" aria-busy="true">
    <svg class="pan w-64" viewBox="0 0 260 170" role="img" aria-label="A pancake flipping in a pan">
      <!-- steam -->
      <g class="steam stroke-paragraph" fill="none" stroke-width="2.2" stroke-linecap="round">
        <path d="M92 52 q-6 -8 0 -16 q6 -8 0 -16" />
        <path d="M150 48 q-6 -8 0 -16 q6 -8 0 -16" style="animation-delay: 0.6s" />
      </g>
      <!-- flipping pancake -->
      <g class="flip">
        <ellipse cx="120" cy="104" rx="52" ry="12" class="fill-golden stroke-paragraph" stroke-width="2.5" />
        <path d="M100 102 q6 -3 12 0 M126 106 q6 -3 12 0" fill="none" class="stroke-golden-deep" stroke-width="2.5" stroke-linecap="round" />
      </g>
      <!-- pan -->
      <g class="pan-body">
        <path d="M198 118 L250 108 a6 6 0 0 1 2 12 L200 130 Z" class="fill-paragraph" />
        <path d="M44 114 h152 a6 6 0 0 1 6 6 c-4 18 -30 28 -82 28 s-78 -10 -82 -28 a6 6 0 0 1 6 -6 z" class="fill-paragraph" />
        <ellipse cx="120" cy="115" rx="78" ry="9" class="fill-paragraph stroke-surface" stroke-opacity="0.25" stroke-width="2" />
      </g>
    </svg>

    <h2 class="mt-6 text-2xl font-semibold tracking-brand">
      Cooking up <span class="break-all">{{ host }}</span>
    </h2>

    <div class="relative mt-2 h-7 w-full overflow-hidden" aria-live="polite">
      <Transition name="step" mode="out-in">
        <p :key="step" class="text-paragraph/70">{{ steps[step] }}…</p>
      </Transition>
    </div>

    <ol class="mt-4 flex gap-2" aria-hidden="true">
      <li
        v-for="(_, i) in steps"
        :key="i"
        class="h-1.5 w-4 rounded-full bg-paragraph/15 transition-all duration-500 data-reached:w-8 data-reached:bg-accent"
        :data-reached="i <= step || undefined"
      />
    </ol>

    <button type="button" class="btn-secondary btn-sm mt-8" @click="emit('cancel')">
      <Icon name="x" />
      Cancel
    </button>
  </section>
</template>

<style scoped>
.flip {
    transform-box: fill-box;
    transform-origin: 50% 50%;
    animation: flip 1.8s cubic-bezier(0.45, 0, 0.35, 1) infinite;
}

.pan-body {
    transform-box: view-box;
    transform-origin: 230px 120px;
    animation: toss 1.8s ease-in-out infinite;
}

.steam path {
    opacity: 0;
    animation: steam 2.4s ease-out infinite;
}

/* up, a full turn in the air, and a squashy landing */
@keyframes flip {
    0%, 12% { transform: translateY(0) rotate(0deg) scaleY(1); }
    20% { transform: translateY(-4px) scaleY(1); }
    50% { transform: translateY(-78px) rotate(180deg) scaleY(0.6); }
    80% { transform: translateY(0) rotate(360deg) scaleY(1); }
    86% { transform: translateY(2px) rotate(360deg) scale(1.06, 0.85); }
    100% { transform: translateY(0) rotate(360deg) scale(1, 1); }
}

@keyframes toss {
    0%, 10%, 30%, 100% { transform: rotate(0deg); }
    18% { transform: rotate(5deg); }
}

@keyframes steam {
    0% { opacity: 0; transform: translateY(8px); }
    40% { opacity: 0.35; }
    100% { opacity: 0; transform: translateY(-10px); }
}

.step-enter-active,
.step-leave-active {
    transition: opacity 200ms ease, transform 200ms ease;
}

.step-enter-from {
    opacity: 0;
    transform: translateY(10px);
}

.step-leave-to {
    opacity: 0;
    transform: translateY(-10px);
}
</style>
