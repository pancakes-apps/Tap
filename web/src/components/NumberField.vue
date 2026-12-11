<script setup lang="ts">
import { ref, watch } from "vue"

// A number typed into a settings field. The store only gets a value that is in range,
// so what's saved is always valid; a wrong one shows an error under the field instead.
const props = withDefaults(defineProps<{
  id: string
  label: string
  /** Shown under the field when there's no error. */
  hint: string
  min: number
  max: number
  /** Whole numbers only. */
  integer?: boolean
  step?: number
  /** Leaving the field empty sets null (e.g. "auto"); `placeholder` says what that means. */
  optional?: boolean
  placeholder?: string
}>(), { integer: true, step: 1, optional: false, placeholder: undefined })

const model = defineModel<number | null>({ required: true })

// v-model on a number input gives a number once something valid-looking is typed, "" otherwise.
const text = ref<string | number>(model.value === null ? "" : model.value)
const error = ref("")

/** The value the text stands for, or undefined if it isn't a valid one. */
function parse(value: string | number): number | null | undefined {
  if (String(value).trim() === "") return props.optional ? null : undefined
  const n = Number(value)
  if (!Number.isFinite(n) || n < props.min || n > props.max) return undefined
  if (props.integer && !Number.isInteger(n)) return undefined
  return n
}

watch(text, (value) => {
  const n = parse(value)
  if (n === undefined) {
    const kind = props.integer ? "a whole number" : "a number"
    error.value = `Enter ${kind} from ${props.min.toLocaleString("en")} to ${props.max.toLocaleString("en")}${props.optional ? ", or leave it empty" : ""}.`
    return
  }
  error.value = ""
  model.value = n
})

// Reset to defaults changes the value from outside: show it.
watch(model, (value) => {
  if (parse(text.value) !== value) text.value = value === null ? "" : value
})
</script>

<template>
  <div>
    <label :for="id" class="field-label">{{ label }}</label>
    <input
      :id="id"
      v-model="text"
      type="number"
      :inputmode="integer ? 'numeric' : 'decimal'"
      :min="min"
      :max="max"
      :step="step"
      :placeholder="placeholder"
      class="input mt-2"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="`${id}-hint`"
    >
    <p v-if="error" :id="`${id}-hint`" class="field-error mt-1">{{ error }}</p>
    <p v-else :id="`${id}-hint`" class="hint mt-1">{{ hint }}</p>
  </div>
</template>
