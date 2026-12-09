<script setup lang="ts">
import { computed, ref } from "vue"
import type { ScrapeResult } from "../api"

const props = defineProps<{ result: ScrapeResult }>()
const emit = defineEmits<{ back: [] }>()

// Each result mounts this component fresh, so it always opens on HTML.
const showMarkdown = ref(false)
const content = computed(() =>
  showMarkdown.value ? props.result.site_data_as_markdown : props.result.site_data_as_html,
)

const copied = ref(false)
async function copy() {
  await navigator.clipboard.writeText(content.value)
  copied.value = true
  setTimeout(() => (copied.value = false), 3000)
}
</script>

<template>
  <div class="w-full mb-8">
    <div class="w-full flex justify-between items-center mb-6">
      <h3 class="text-2xl">Here's what we found</h3>
      <div class="space-x-4">
        <button type="button" class="text-sm text-black/50 hover:text-black cursor-pointer inline-block" @click="showMarkdown = !showMarkdown">
          {{ showMarkdown ? "Show HTML" : "Show Markdown" }}
        </button>
        <button type="button" class="text-sm text-black/50 hover:text-black cursor-pointer inline-block" @click="copy">
          {{ copied ? "Copied!" : "Copy" }}
        </button>
      </div>
    </div>
    <div class="text-sm max-h-[70vh] overflow-scroll" style="scrollbar-color: rgb(106, 106, 106) transparent; scrollbar-width: thin;">
      <code class="whitespace-pre-line">{{ content }}</code>
    </div>
    <button type="button" class="text-base mt-4 block cursor-pointer" style="font-weight: 200;" @click="emit('back')">
      <span class="mr-1">&lt;-</span>Try it with another site
    </button>
  </div>
</template>
