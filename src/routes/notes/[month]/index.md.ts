import type { APIRoute } from "astro"
import type { CollectionEntry } from "astro:content"
import { noteCalendar, published } from "../../../core/publishing/content"
import { markdownResponse, notesMonthMarkdown, siteOrigin } from "../../../core/publishing/markdown-pages"

interface Props {
  months: string[]
  entries: CollectionEntry<"notes">[]
}

export async function getStaticPaths() {
  const { months, groups } = noteCalendar(await published("notes"))
  return months.map((month) => ({ params: { month }, props: { months, entries: groups.get(month)! } }))
}

export const GET: APIRoute<Props> = ({ params, props, site }) => markdownResponse(notesMonthMarkdown(params.month!, props.months, props.entries, siteOrigin(site)))
