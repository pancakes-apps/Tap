import type { GbnfJsonSchema } from "node-llama-cpp"
import type { Fact, FieldValue } from "../shared/analysis"
import { asksForFields, defaultLlmSettings, type LlmField, type LlmSettings } from "../shared/llm-settings"
import { GrammarError, type LoadedModel } from "./model-runner"

/**
 * The shape each section's answer is forced into, built from the settings: only
 * the outputs that are on, and the user's fields, each one null when the page doesn't say.
 */
export function sectionSchema(settings: LlmSettings): GbnfJsonSchema {
  const properties: Record<string, GbnfJsonSchema> = {}
  if (settings.outputs.summary) {
    properties.summary = { type: "string" }
    properties.key_points = { type: "array", items: { type: "string" }, minItems: 1, maxItems: settings.maxKeyPoints }
  }
  if (settings.outputs.facts) {
    properties.facts = {
      type: "array",
      items: {
        type: "object",
        properties: { label: { type: "string" }, value: { type: "string" } },
        required: ["label", "value"],
      },
      minItems: 1,
      maxItems: settings.maxFacts,
    }
  }
  if (asksForFields(settings)) {
    properties[FIELDS_KEY] = {
      type: "object",
      properties: Object.fromEntries(settings.fields.map((f) => [f.key, fieldSchema(f)])),
      required: settings.fields.map((f) => f.key),
    }
  }
  return { type: "object", properties, required: Object.keys(properties) } as GbnfJsonSchema
}

/** Where the model puts the user's fields in its answer. */
const FIELDS_KEY = "your_fields"

function fieldSchema(field: LlmField): GbnfJsonSchema {
  switch (field.type) {
    case "text": return { type: ["string", "null"] }
    case "number": return { type: ["number", "null"] }
    case "yes-no": return { type: ["boolean", "null"] }
    case "list": return { oneOf: [{ type: "array", items: { type: "string" } }, { type: "null" }] }
  }
}

interface SectionAnswer {
  summary: string
  keyPoints: string[]
  facts: Fact[]
  /** The user's fields as this section answered them; null when they weren't asked for. */
  fields: Record<string, FieldValue> | null
}

export interface AnalyseOptions {
  /** How the model runs and what it gives back. Defaults to DEFAULT_LLM_SETTINGS. */
  settings?: LlmSettings
  /** Called before the model reads each section, from 1. */
  onSectionStart?: (section: number, sections: number) => void
  /** Called with each section's raw answer as it comes in (the run record). */
  onSection?: (section: { section: number; sections: number; raw: string | null; error?: string }) => void
  /** Stops the run with its reason, between sections or mid-answer. */
  signal?: AbortSignal
}

export interface Analysis {
  /** Only when Summary and key points is on. */
  markdown?: string
  /** Only when Facts is on. */
  facts?: Fact[]
  /** Only when fields were asked for. */
  fields?: Record<string, FieldValue>
  sections: number
}

/** The page's Markdown in sections of `sectionLines` lines, leaving out sections with no text. */
export function splitSections(markdown: string, sectionLines: number): string[] {
  const lines = markdown.split("\n")
  const sections: string[] = []
  for (let i = 0; i < lines.length; i += sectionLines) {
    const section = lines.slice(i, i + sectionLines).join("\n")
    if (section.trim()) sections.push(section)
  }
  return sections
}

/**
 * Has the model read the page section by section. Each section gets a fresh
 * context carrying only the summary of the section before (unless the settings
 * turn that off), so a long page never overflows the model. Key points and facts
 * already seen in an earlier section are dropped; for the user's fields the first
 * value found wins and lists are merged. A section the model gives no usable answer
 * for becomes a plain note, and the run goes on. Only a GrammarError stops it.
 */
export async function analysePage(markdown: string, model: LoadedModel, options: AnalyseOptions = {}): Promise<Analysis> {
  const settings = options.settings ?? defaultLlmSettings()
  const { outputs } = settings
  const withFields = asksForFields(settings)
  const sections = splitSections(markdown, settings.sectionLines)

  const parts: string[] = []
  const facts: Fact[] = []
  const fields: Record<string, FieldValue> = Object.fromEntries(settings.fields.map((f) => [f.key, null]))
  const result = (): Analysis => ({
    ...(outputs.summary && { markdown: parts.join("\n\n---\n\n") }),
    ...(outputs.facts && { facts }),
    ...(withFields && { fields }),
    sections: sections.length,
  })

  if (sections.length === 0) {
    parts.push("_The page had no text for the model to read._")
    return result()
  }

  const schema = sectionSchema(settings)
  const seenPoints = new Set<string>()
  const seenFacts = new Set<string>()
  const seenItems = new Map<string, Set<string>>(settings.fields.map((f) => [f.key, new Set()]))
  let previousSummary = ""

  for (const [i, text] of sections.entries()) {
    options.signal?.throwIfAborted()
    const number = i + 1
    const heading = `## Section ${number} of ${sections.length}`
    options.onSectionStart?.(number, sections.length)

    let raw: string | null = null
    let error: string | undefined
    try {
      const carried = settings.carrySummary ? previousSummary : ""
      raw = await model.answer(sectionPrompt(text, number, sections.length, carried, settings), schema, {
        signal: options.signal,
        temperature: settings.temperature,
        maxTokens: settings.maxTokens ?? undefined,
      })
    } catch (err) {
      options.signal?.throwIfAborted()
      if (err instanceof GrammarError) throw err
      error = err instanceof Error ? err.message : String(err)
      console.error(`The model failed on section ${number} of ${sections.length}:`, err)
    }
    options.onSection?.({ section: number, sections: sections.length, raw, error })

    const answer = raw === null ? null : parseAnswer(raw, settings)
    if (!answer) {
      parts.push(`${heading}\n\n_The model didn't give a usable answer for this section, so it's left out._`)
      continue
    }

    // A summary that repeats the one before says nothing new: small models copy it from the prompt.
    const summary = answer.summary && normalise(answer.summary) !== normalise(previousSummary) ? answer.summary : ""
    if (summary) previousSummary = summary
    const points = answer.keyPoints.filter((p) => firstTime(seenPoints, normalise(p)))
    facts.push(...answer.facts.filter((f) => firstTime(seenFacts, `${normalise(f.label)}|${normalise(f.value)}`)))
    if (answer.fields) mergeFields(fields, answer.fields, seenItems)

    const body = [
      summary,
      points.length ? `**Key points**\n\n${points.map((p) => `- ${p}`).join("\n")}` : "_No new key points in this section._",
    ].filter(Boolean)
    parts.push([heading, ...body].join("\n\n"))
  }

  return result()
}

/** Adds one section's field values: the first value of a single field wins, lists gain their new items. */
function mergeFields(into: Record<string, FieldValue>, section: Record<string, FieldValue>, seenItems: Map<string, Set<string>>) {
  for (const [key, value] of Object.entries(section)) {
    if (value === null) continue
    if (Array.isArray(value)) {
      const seen = seenItems.get(key)!
      const items = value.filter((item) => firstTime(seen, normalise(item)))
      if (items.length) into[key] = [...((into[key] as string[] | null) ?? []), ...items]
    } else if (into[key] === null) {
      into[key] = value
    }
  }
}

/**
 * The prompt for one section. It describes the answer in words and never shows an
 * example answer: small models copy an example's placeholder text instead of reading
 * the page. The grammar (sectionSchema) already forces the JSON shape.
 */
function sectionPrompt(text: string, number: number, total: number, previousSummary: string, settings: LlmSettings): string {
  const { outputs } = settings
  const withFields = asksForFields(settings)
  const asked = [
    outputs.summary && `- summary: one or two sentences, in your own words, on what this part of the page is about.
- key_points: 1 to ${settings.maxKeyPoints} short points about the content of this part.`,
    outputs.facts && `- facts: 1 to ${settings.maxFacts} pieces of data found in this part, like names, titles, numbers, dates or prices. Each has a label saying what it is and a value copied word for word from the text.`,
    withFields && `- ${FIELDS_KEY}: an object with one value for each of these keys, taken from this part of the page:
${settings.fields.map((f) => `  - ${f.key} (${TYPE_WORDS[f.type]}): ${f.description}`).join("\n")}
  If this part of the page doesn't say, give null for that key. Don't guess.`,
  ].filter(Boolean) as string[]
  const count = (outputs.summary ? 2 : 0) + (outputs.facts ? 1 : 0) + (withFields ? 1 : 0)

  return [
    `You are reading part ${number} of ${total} of a web page. Report what this part says.`,
    `Here is part ${number}, between the lines:\n-----\n${forTheModel(text)}\n-----`,
    previousSummary && `Earlier parts were about: ${previousSummary}\nDon't repeat that: describe only what is new in part ${number}.`,
    `Answer in JSON with ${COUNT_WORDS[count]} ${count === 1 ? "field" : "fields"}:
${asked.join("\n")}
Use only what this part of the page says. Don't add anything you know from elsewhere.`,
    settings.instructions && `The person who asked for this added these instructions:\n${settings.instructions}`,
  ].filter(Boolean).join("\n\n")
}

const COUNT_WORDS = ["no", "one", "two", "three", "four"]

/** How each field type is named to the model. */
const TYPE_WORDS: Record<LlmField["type"], string> = {
  text: "text",
  number: "a number",
  "yes-no": "true or false",
  list: "a list of text",
}

/**
 * The section as the model reads it: links and images become their text, so URLs
 * don't fill the model's context, and links with no text are dropped.
 */
export function forTheModel(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** The answer with its strings trimmed and empty ones dropped, or null if there's nothing usable in it. */
function parseAnswer(raw: string, settings: LlmSettings): SectionAnswer | null {
  let data: any
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!data || typeof data !== "object") return null

  const summary = settings.outputs.summary && typeof data.summary === "string" ? data.summary.trim() : ""
  const keyPoints = (settings.outputs.summary && Array.isArray(data.key_points) ? data.key_points : [])
    .filter((p: unknown): p is string => typeof p === "string")
    .map((p: string) => p.trim())
    .filter(Boolean)
    .slice(0, settings.maxKeyPoints)
  const facts: Fact[] = (settings.outputs.facts && Array.isArray(data.facts) ? data.facts : [])
    .filter((f: any) => typeof f?.label === "string" && typeof f.value === "string")
    .map((f: Fact) => ({ label: f.label.trim(), value: f.value.trim() }))
    .filter((f: Fact) => f.label && f.value)
    .slice(0, settings.maxFacts)

  const given = data[FIELDS_KEY]
  const fields = asksForFields(settings) && given && typeof given === "object" && !Array.isArray(given)
    ? Object.fromEntries(settings.fields.map((f) => [f.key, fieldValue(f, given[f.key])]))
    : null

  if (!summary && keyPoints.length === 0 && facts.length === 0 && !fields) return null
  return { summary, keyPoints, facts, fields }
}

/** One field's value in the type asked for, or null when it's empty or not that type. */
function fieldValue(field: LlmField, value: unknown): FieldValue {
  switch (field.type) {
    case "text":
      return typeof value === "string" && value.trim() ? value.trim() : null
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? value : null
    case "yes-no":
      return typeof value === "boolean" ? value : null
    case "list": {
      if (!Array.isArray(value)) return null
      const items = value.filter((v): v is string => typeof v === "string").map((v) => v.trim()).filter(Boolean)
      return items.length ? items : null
    }
  }
}

function normalise(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ")
}

function firstTime(seen: Set<string>, key: string): boolean {
  if (seen.has(key)) return false
  seen.add(key)
  return true
}
