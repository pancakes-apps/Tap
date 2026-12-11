// What POST /llm/scrape returns on top of the normal scrape result. The UI reads these (ticket 06).

/** Something the model found on the page, e.g. { label: "Price", value: "€12" }. */
export interface Fact {
  label: string
  value: string
}

export interface PageAnalysis {
  /** The analysis as Markdown: one part per section, each a summary and key points. */
  analysis_markdown: string
  /** Facts from every section, repeats dropped. */
  facts: Fact[]
}
