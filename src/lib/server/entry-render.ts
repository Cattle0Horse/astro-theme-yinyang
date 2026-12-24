import type { MarkdownHeading } from "astro"
import type { articleMarkup } from "./markup"
import type { CollectionEntry, render } from "astro:content"
import { dateParts } from "./content-format"

export type RenderedEntry = Omit<ReturnType<typeof articleMarkup>, "headings"> & { scope: string; toc: MarkdownHeading[] }

export type MarkdownContent = Awaited<ReturnType<typeof render>>["Content"]

export interface RenderedNote {
  entry: CollectionEntry<"notes">
  rendered: RenderedEntry
}

const renderedEntries = new Map<string, Promise<RenderedEntry>>()

export function cachedRenderedEntry(key: string, load: () => Promise<RenderedEntry>): Promise<RenderedEntry> {
  if (import.meta.env.DEV) return load()
  const cached = renderedEntries.get(key)
  if (cached) return cached
  const pending = load()
  renderedEntries.set(key, pending)
  return pending
}

export function notePreview({ entry, rendered }: RenderedNote) {
  const content = rendered.note
  if (!content) return { toggle: false }
  if (entry.data.title) return { toggle: true }
  if (content.single) return { toggle: false, measure: true }
  return { toggle: true, excerpt: content.excerpt }
}

export function groupNotes(notes: RenderedNote[], unit: "day" | "month") {
  const dated = notes.map((note) => ({ ...note, date: dateParts(note.entry.data.date) }))
  return Map.groupBy(dated, ({ date }) => (unit === "day" ? date.day : date.year + " / " + date.month))
}
