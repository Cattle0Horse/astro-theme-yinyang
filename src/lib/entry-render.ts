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

export function groupNotes(notes: RenderedNote[], unit: "day" | "month") {
  const dated = notes.map((note) => ({ ...note, date: dateParts(note.entry.data.date) }))
  return Map.groupBy(dated, ({ date }) => (unit === "day" ? date.day : date.year + " / " + date.month))
}
