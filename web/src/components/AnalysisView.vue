<script setup lang="ts">
import { computed } from "vue"

// The model's analysis as readable sections. The server writes it as Markdown in a
// fixed shape (services/analyser.ts): "## Section N of M", a summary, "**Key points**"
// with "- " items, an italic note, and "---" between sections. It's read here
// block by block into plain text, never as HTML: the model only repeats what a page said.
const props = defineProps<{ markdown: string }>()

type Block =
  | { kind: "heading" | "label" | "note" | "text"; text: string }
  | { kind: "list"; items: string[] }

interface Section {
  title: string
  blocks: Block[]
}

const sections = computed<Section[]>(() =>
  props.markdown.split(/\n-{3,}\n/).map((part) => {
    const section: Section = { title: "", blocks: [] }
    for (const chunk of part.split(/\n{2,}/).map((c) => c.trim()).filter(Boolean)) {
      const lines = chunk.split("\n")
      if (/^#{1,6}\s/.test(chunk) && lines.length === 1) {
        if (!section.title) section.title = chunk.replace(/^#+\s*/, "")
        else section.blocks.push({ kind: "heading", text: chunk.replace(/^#+\s*/, "") })
      } else if (lines.every((l) => /^[-*]\s/.test(l))) {
        section.blocks.push({ kind: "list", items: lines.map((l) => l.replace(/^[-*]\s+/, "")) })
      } else if (/^\*\*[^*]+\*\*$/.test(chunk)) {
        section.blocks.push({ kind: "label", text: chunk.slice(2, -2) })
      } else if (/^_[^_]+_$/.test(chunk)) {
        section.blocks.push({ kind: "note", text: chunk.slice(1, -1) })
      } else {
        section.blocks.push({ kind: "text", text: chunk })
      }
    }
    return section
  }),
)
</script>

<template>
  <div class="flex flex-col gap-8">
    <section v-for="(section, i) in sections" :key="i" class="flex flex-col gap-3">
      <h3 v-if="section.title" class="card-title">{{ section.title }}</h3>
      <template v-for="(block, j) in section.blocks" :key="j">
        <ul v-if="block.kind === 'list'" class="list-disc space-y-1 pl-6">
          <li v-for="(item, k) in block.items" :key="k">{{ item }}</li>
        </ul>
        <p v-else-if="block.kind === 'label' || block.kind === 'heading'" class="font-semibold">{{ block.text }}</p>
        <p v-else-if="block.kind === 'note'" class="hint italic">{{ block.text }}</p>
        <p v-else class="whitespace-pre-line">{{ block.text }}</p>
      </template>
    </section>
  </div>
</template>
