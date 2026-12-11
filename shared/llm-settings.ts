// LLM Assisted settings: how the model runs, what it gives back and the user's own
// fields. Their shape, defaults, limits and how to check them. Shared by the server
// (which trusts nothing it receives) and the UI (which stores them).

export const FIELD_TYPES = ["text", "number", "yes-no", "list"] as const
export type FieldType = (typeof FIELD_TYPES)[number]

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  text: "Text",
  number: "Number",
  "yes-no": "Yes or no",
  list: "List of text",
}

/** One of the user's own fields: the model fills it in for every section. */
export interface LlmField {
  /** The name in the JSON, e.g. "price". */
  key: string
  /** What to look for, given to the model as a description, never as an example value. */
  description: string
  type: FieldType
}

export const DEVICES = ["auto", "cpu"] as const
export type Device = (typeof DEVICES)[number]

export interface LlmSettings {
  /** 0 always picks the likeliest words; higher values let the model vary. */
  temperature: number
  /** Longest answer per section, in tokens. Null leaves it to node-llama-cpp. */
  maxTokens: number | null
  /** The model's context size, in tokens. Null lets node-llama-cpp pick ("auto"). */
  contextSize: number | null
  /** "auto" uses the GPU when there is one; "cpu" never does. */
  device: Device
  /** Lines of the page's Markdown the model reads at a time. */
  sectionLines: number
  /** Whether each section's prompt carries the summary of the section before. */
  carrySummary: boolean
  /** Most key points per section. */
  maxKeyPoints: number
  /** Most facts per section. */
  maxFacts: number
  /** Added after Tap's built-in prompt. Never replaces it or the forced JSON shape. */
  instructions: string
  /** What the model gives back. At least one is on (and "fields" counts only with fields). */
  outputs: { summary: boolean; facts: boolean; fields: boolean }
  fields: LlmField[]
}

// The defaults give exactly the prompts and results Tap gave before these settings existed.
export const DEFAULT_LLM_SETTINGS: LlmSettings = {
  temperature: 0,
  maxTokens: null,
  contextSize: null,
  device: "auto",
  sectionLines: 300,
  carrySummary: true,
  maxKeyPoints: 5,
  maxFacts: 8,
  instructions: "",
  outputs: { summary: true, facts: true, fields: true },
  fields: [],
}

export const TEMPERATURE_RANGE = { min: 0, max: 2 } as const
export const MAX_TOKENS_RANGE = { min: 16, max: 8192 } as const
export const CONTEXT_SIZE_RANGE = { min: 512, max: 32768 } as const
export const SECTION_LINES_RANGE = { min: 50, max: 1000 } as const
export const KEY_POINTS_RANGE = { min: 1, max: 20 } as const
export const FACTS_RANGE = { min: 1, max: 30 } as const
export const MAX_INSTRUCTIONS_LENGTH = 2000
/**
 * Fields we recommend at most: every section asks for every field, so more fields mean a
 * longer prompt and answer, and small models leave more of them empty or wrong. Not enforced.
 */
export const RECOMMENDED_FIELDS = 20
/** Only a safety limit on what the server accepts, far above anything useful. */
export const MAX_FIELDS = 200
export const MAX_FIELD_KEY_LENGTH = 40
export const MAX_FIELD_DESCRIPTION_LENGTH = 200
/** A field's key: letters, digits, _ and -. */
export const FIELD_KEY_PATTERN = /^[A-Za-z0-9_-]+$/

export function defaultLlmSettings(): LlmSettings {
  return structuredClone(DEFAULT_LLM_SETTINGS)
}

export class LlmSettingsError extends Error {}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value)

function wholeNumber(value: unknown, range: { min: number; max: number }, message: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < range.min || value > range.max) {
    throw new LlmSettingsError(message)
  }
  return value
}

function onOff(value: unknown, message: string): boolean {
  if (typeof value !== "boolean") throw new LlmSettingsError(message)
  return value
}

/** The problem with a field's key, or "" if it's fine. `others` are the keys of the other fields. */
export function fieldKeyProblem(key: string, others: string[] = []): string {
  if (!key) return "Give the field a key, like price."
  if (key.length > MAX_FIELD_KEY_LENGTH) return `Keep the key to ${MAX_FIELD_KEY_LENGTH} characters.`
  if (!FIELD_KEY_PATTERN.test(key)) return `"${key}" can only use letters, digits, _ and -.`
  if (others.includes(key)) return `You already have a field called "${key}".`
  return ""
}

/** The problem with what a field looks for, or "" if it's fine. */
export function fieldDescriptionProblem(description: string): string {
  if (!description) return "Say what the model should look for."
  if (description.length > MAX_FIELD_DESCRIPTION_LENGTH) return `Keep it to ${MAX_FIELD_DESCRIPTION_LENGTH} characters.`
  return ""
}

function parseField(input: unknown, others: string[]): LlmField {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new LlmSettingsError("Each field needs a key, what to look for and a type.")
  }
  const raw = input as Record<string, unknown>
  const key = typeof raw.key === "string" ? raw.key.trim() : ""
  const keyProblem = fieldKeyProblem(key, others)
  if (keyProblem) throw new LlmSettingsError(keyProblem)
  const description = typeof raw.description === "string" ? raw.description.trim().replace(/\s+/g, " ") : ""
  const descriptionProblem = fieldDescriptionProblem(description)
  if (descriptionProblem) throw new LlmSettingsError(`Field "${key}": ${descriptionProblem}`)
  if (!isOneOf(FIELD_TYPES, raw.type)) {
    throw new LlmSettingsError(`Field "${key}" needs a type: text, number, yes or no, or a list of text.`)
  }
  return { key, description, type: raw.type }
}

/**
 * Turns untrusted input into complete LLM settings. Missing fields take their default;
 * a field that is present but wrong throws an LlmSettingsError with a message for people.
 */
export function parseLlmSettings(input: unknown): LlmSettings {
  if (input === undefined || input === null) return defaultLlmSettings()
  if (typeof input !== "object" || Array.isArray(input)) throw new LlmSettingsError("LLM settings must be an object.")
  const raw = input as Record<string, unknown>
  const s = defaultLlmSettings()

  if (raw.temperature !== undefined) {
    const t = raw.temperature
    if (typeof t !== "number" || !Number.isFinite(t) || t < TEMPERATURE_RANGE.min || t > TEMPERATURE_RANGE.max) {
      throw new LlmSettingsError(`The temperature must be a number from ${TEMPERATURE_RANGE.min} to ${TEMPERATURE_RANGE.max}.`)
    }
    s.temperature = t
  }

  if (raw.maxTokens !== undefined && raw.maxTokens !== null) {
    s.maxTokens = wholeNumber(raw.maxTokens, MAX_TOKENS_RANGE,
      `The longest answer must be a whole number from ${MAX_TOKENS_RANGE.min} to ${MAX_TOKENS_RANGE.max} tokens, or left to the model.`)
  }

  if (raw.contextSize !== undefined && raw.contextSize !== null) {
    s.contextSize = wholeNumber(raw.contextSize, CONTEXT_SIZE_RANGE,
      `The context size must be a whole number from ${CONTEXT_SIZE_RANGE.min} to ${CONTEXT_SIZE_RANGE.max} tokens, or auto.`)
  }

  if (raw.device !== undefined) {
    if (!isOneOf(DEVICES, raw.device)) throw new LlmSettingsError("The model runs either on auto or on the CPU only.")
    s.device = raw.device
  }

  if (raw.sectionLines !== undefined) {
    s.sectionLines = wholeNumber(raw.sectionLines, SECTION_LINES_RANGE,
      `A section must be a whole number from ${SECTION_LINES_RANGE.min} to ${SECTION_LINES_RANGE.max} lines.`)
  }

  if (raw.carrySummary !== undefined) {
    s.carrySummary = onOff(raw.carrySummary, "Carrying the summary over must be on or off.")
  }

  if (raw.maxKeyPoints !== undefined) {
    s.maxKeyPoints = wholeNumber(raw.maxKeyPoints, KEY_POINTS_RANGE,
      `Key points per section must be a whole number from ${KEY_POINTS_RANGE.min} to ${KEY_POINTS_RANGE.max}.`)
  }

  if (raw.maxFacts !== undefined) {
    s.maxFacts = wholeNumber(raw.maxFacts, FACTS_RANGE,
      `Facts per section must be a whole number from ${FACTS_RANGE.min} to ${FACTS_RANGE.max}.`)
  }

  if (raw.instructions !== undefined) {
    if (typeof raw.instructions !== "string" || raw.instructions.length > MAX_INSTRUCTIONS_LENGTH) {
      throw new LlmSettingsError(`Your instructions must be plain text, up to ${MAX_INSTRUCTIONS_LENGTH.toLocaleString("en")} characters.`)
    }
    s.instructions = raw.instructions.trim()
  }

  if (raw.outputs !== undefined) {
    if (!raw.outputs || typeof raw.outputs !== "object" || Array.isArray(raw.outputs)) {
      throw new LlmSettingsError("What the model gives back must be an object.")
    }
    const o = raw.outputs as Record<string, unknown>
    if (o.summary !== undefined) s.outputs.summary = onOff(o.summary, "Summary and key points must be on or off.")
    if (o.facts !== undefined) s.outputs.facts = onOff(o.facts, "Facts must be on or off.")
    if (o.fields !== undefined) s.outputs.fields = onOff(o.fields, "Your fields must be on or off.")
  }

  if (raw.fields !== undefined) {
    if (!Array.isArray(raw.fields) || raw.fields.length > MAX_FIELDS) {
      throw new LlmSettingsError(`List up to ${MAX_FIELDS} fields.`)
    }
    const fields: LlmField[] = []
    for (const f of raw.fields) fields.push(parseField(f, fields.map((x) => x.key)))
    s.fields = fields
  }

  if (!s.outputs.summary && !s.outputs.facts && !s.outputs.fields) {
    throw new LlmSettingsError("Turn on at least one thing for the model to give back.")
  }
  if (!s.outputs.summary && !s.outputs.facts && s.fields.length === 0) {
    throw new LlmSettingsError("Add a field for the model to fill in, or turn Summary or Facts back on.")
  }

  return s
}

/** Whether the run asks the model for the user's fields. */
export const asksForFields = (s: LlmSettings) => s.outputs.fields && s.fields.length > 0
