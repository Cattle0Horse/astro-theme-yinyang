import type { APIRoute } from "astro"
import type { CollectionEntry } from "astro:content"
import { published, tagsFor } from "../../../core/publishing/content"
import { blogTagMarkdown, markdownResponse, siteOrigin } from "../../../core/publishing/markdown-pages"

interface Props {
  label: string
  entries: CollectionEntry<"posts">[]
}

export async function getStaticPaths() {
  return tagsFor(await published("posts")).map(({ id, label, entries }) => ({ params: { tag: id }, props: { label, entries } }))
}

export const GET: APIRoute<Props> = ({ props, site }) => markdownResponse(blogTagMarkdown(props.label, props.entries, siteOrigin(site)))
