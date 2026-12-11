// What POST /llm/scrape returns on top of the normal scrape result. The UI reads these (tickets 06 and 09).

/** Something the model found on the page, e.g. { label: "Price", value: "€12" }. */
export interface Fact {
  label: string
  value: string
}

/** A value of one of the user's own fields; null when the page doesn't say. */
export type FieldValue = string | number | boolean | string[] | null

export interface PageAnalysis {
  /** The analysis as Markdown: one part per section, each a summary and key points. Left out when Summary is off. */
  analysis_markdown?: string
  /** Facts from every section, repeats dropped. Left out when Facts is off. */
  facts?: Fact[]
  /** The user's own fields, in their order, merged across sections. Only when fields were asked for. */
  fields?: Record<string, FieldValue>
}
