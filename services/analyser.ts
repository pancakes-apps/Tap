import type { Fact } from "../shared/analysis"
import type { LoadedModel } from "./model-runner"

/** Lines of scraped Markdown the model reads at a time. */
export const SECTION_LINES = 300

const MAX_KEY_POINTS = 5
const MAX_FACTS = 8

/** The shape every section's answer is forced into. */
export const SECTION_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    key_points: { type: "array", items: { type: "string" }, minItems: 1, maxItems: MAX_KEY_POINTS },
    facts: {
      type: "array",
      items: {
        type: "object",
        properties: { label: { type: "string" }, value: { type: "string" } },
        required: ["label", "value"],
      },
      minItems: 1,
      maxItems: MAX_FACTS,
    },
  },
  required: ["summary", "key_points", "facts"],
} as const

interface SectionAnswer {
  summary: string
  keyPoints: string[]
  facts: Fact[]
}

export interface AnalyseOptions {
  /** Called before the model reads each section, from 1. */
  onSectionStart?: (section: number, sections: number) => void
  /** Called with each section's raw answer as it comes in (the run record). */
  onSection?: (section: { section: number; sections: number; raw: string | null; error?: string }) => void
  /** Stops the run with its reason, between sections or mid-answer. */
  signal?: AbortSignal
}

export interface Analysis {
  markdown: string
  facts: Fact[]
  sections: number
}

/** The page's Markdown in sections of SECTION_LINES lines, leaving out sections with no text. */
export function splitSections(markdown: string): string[] {
  const lines = markdown.split("\n")
  const sections: string[] = []
  for (let i = 0; i < lines.length; i += SECTION_LINES) {
    const section = lines.slice(i, i + SECTION_LINES).join("\n")
    if (section.trim()) sections.push(section)
  }
  return sections
}

/**
 * Has the model read the page section by section. Each section gets a fresh
 * context carrying only the summary of the section before, so a long page never
 * overflows the model. Key points and facts already seen in an earlier section
 * are dropped. A section the model gives no usable answer for becomes a plain
 * note, and the run goes on.
 */
export async function analysePage(markdown: string, model: LoadedModel, options: AnalyseOptions = {}): Promise<Analysis> {
  const sections = splitSections(markdown)
  if (sections.length === 0) {
    return { markdown: "_The page had no text for the model to read._", facts: [], sections: 0 }
  }

  const parts: string[] = []
  const facts: Fact[] = []
  const seenPoints = new Set<string>()
  const seenFacts = new Set<string>()
  let previousSummary = ""

  for (const [i, text] of sections.entries()) {
    options.signal?.throwIfAborted()
    const number = i + 1
    const heading = `## Section ${number} of ${sections.length}`
    options.onSectionStart?.(number, sections.length)

    let raw: string | null = null
    let error: string | undefined
    try {
      raw = await model.answer(sectionPrompt(text, number, sections.length, previousSummary), SECTION_SCHEMA, options.signal)
    } catch (err) {
      options.signal?.throwIfAborted()
      error = err instanceof Error ? err.message : String(err)
      console.error(`The model failed on section ${number} of ${sections.length}:`, err)
    }
    options.onSection?.({ section: number, sections: sections.length, raw, error })

    const answer = raw === null ? null : parseAnswer(raw)
    if (!answer) {
      parts.push(`${heading}\n\n_The model didn't give a usable answer for this section, so it's left out._`)
      continue
    }

    // A summary that repeats the one before says nothing new: small models copy it from the prompt.
    const summary = answer.summary && normalise(answer.summary) !== normalise(previousSummary) ? answer.summary : ""
    if (summary) previousSummary = summary
    const points = answer.keyPoints.filter((p) => firstTime(seenPoints, normalise(p)))
    facts.push(...answer.facts.filter((f) => firstTime(seenFacts, `${normalise(f.label)}|${normalise(f.value)}`)))

    const body = [
      summary,
      points.length ? `**Key points**\n\n${points.map((p) => `- ${p}`).join("\n")}` : "_No new key points in this section._",
    ].filter(Boolean)
    parts.push([heading, ...body].join("\n\n"))
  }

  return { markdown: parts.join("\n\n---\n\n"), facts, sections: sections.length }
}

/**
 * The prompt for one section. It describes the answer in words and never shows an
 * example answer: small models copy an example's placeholder text instead of reading
 * the page. The grammar (SECTION_SCHEMA) already forces the JSON shape.
 */
function sectionPrompt(text: string, number: number, total: number, previousSummary: string): string {
  return [
    `You are reading part ${number} of ${total} of a web page. Report what this part says.`,
    `Here is part ${number}, between the lines:\n-----\n${forTheModel(text)}\n-----`,
    previousSummary && `Earlier parts were about: ${previousSummary}\nDon't repeat that: describe only what is new in part ${number}.`,
    `Answer in JSON with three fields:
- summary: one or two sentences, in your own words, on what this part of the page is about.
- key_points: 1 to ${MAX_KEY_POINTS} short points about the content of this part.
- facts: 1 to ${MAX_FACTS} pieces of data found in this part, like names, titles, numbers, dates or prices. Each has a label saying what it is and a value copied word for word from the text.
Use only what this part of the page says. Don't add anything you know from elsewhere.`,
  ].filter(Boolean).join("\n\n")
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
function parseAnswer(raw: string): SectionAnswer | null {
  let data: any
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!data || typeof data !== "object") return null

  const summary = typeof data.summary === "string" ? data.summary.trim() : ""
  const keyPoints = (Array.isArray(data.key_points) ? data.key_points : [])
    .filter((p: unknown): p is string => typeof p === "string")
    .map((p: string) => p.trim())
    .filter(Boolean)
    .slice(0, MAX_KEY_POINTS)
  const facts: Fact[] = (Array.isArray(data.facts) ? data.facts : [])
    .filter((f: any) => typeof f?.label === "string" && typeof f.value === "string")
    .map((f: Fact) => ({ label: f.label.trim(), value: f.value.trim() }))
    .filter((f: Fact) => f.label && f.value)
    .slice(0, MAX_FACTS)

  if (!summary && keyPoints.length === 0 && facts.length === 0) return null
  return { summary, keyPoints, facts }
}

function normalise(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ")
}

function firstTime(seen: Set<string>, key: string): boolean {
  if (seen.has(key)) return false
  seen.add(key)
  return true
}
