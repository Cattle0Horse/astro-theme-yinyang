import type { APIRoute } from "astro"
import type { CollectionEntry } from "astro:content"
import { published, tagsFor, tagsPath } from "../../../../core/publishing/content"
import { markdownResponse, notesTagMarkdown, siteOrigin } from "../../../../core/publishing/markdown-pages"
import { site as siteConfig } from "../../../../site.config"

interface Props {
  label: string
  entries: CollectionEntry<"notes">[]
}

export async function getStaticPaths() {
  return tagsFor(await published("notes")).map(({ id, label, entries }) => ({ params: { tag: id }, props: { label, entries } }))
}

export const GET: APIRoute<Props> = ({ params, props, site }) => {
  const root = tagsPath("notes", params.tag)
  const total = Math.ceil(props.entries.length / siteConfig.postsPerPage)
  return markdownResponse(notesTagMarkdown(props.label, root, props.entries.slice(0, siteConfig.postsPerPage), 1, total, siteOrigin(site)))
}
