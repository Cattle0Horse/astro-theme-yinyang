import type { APIRoute } from "astro"
import type { CollectionEntry } from "astro:content"
import { published, tagsFor, tagsPath } from "../../../../../../core/publishing/content"
import { markdownResponse, notesTagMarkdown, siteOrigin } from "../../../../../../core/publishing/markdown-pages"
import { site as siteConfig } from "../../../../../../site.config"

interface Props {
  label: string
  entries: CollectionEntry<"notes">[]
  current: number
  total: number
}

export async function getStaticPaths() {
  const pageSize = siteConfig.postsPerPage
  return tagsFor(await published("notes")).flatMap(({ id, label, entries }) => {
    const total = Math.ceil(entries.length / pageSize)
    const pages: { params: { tag: string; page: string }; props: Props }[] = []
    for (let current = 2; current <= total; current++) {
      pages.push({
        params: { tag: id, page: String(current) },
        props: { label, entries: entries.slice((current - 1) * pageSize, current * pageSize), current, total }
      })
    }
    return pages
  })
}

export const GET: APIRoute<Props> = ({ params, props, site }) =>
  markdownResponse(notesTagMarkdown(props.label, tagsPath("notes", params.tag), props.entries, props.current, props.total, siteOrigin(site)))
