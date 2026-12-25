import type { APIRoute } from "astro"
import { entryPath, noteCalendar, published, tagsFor, tagsPath } from "../core/publishing/content"
import { basePath } from "../core/publishing/content-format"

const escapeXml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;")

export const GET: APIRoute = async ({ site }) => {
  const origin = site ?? new URL("https://example.com")
  const posts = await published("posts")
  const notes = await published("notes")
  const { months, groups } = noteCalendar(notes)
  const items: { path: string; lastmod?: string }[] = [
    { path: basePath(""), lastmod: posts[0]?.data.date },
    { path: basePath("notes/"), lastmod: notes[0]?.data.date },
    { path: tagsPath("posts"), lastmod: posts[0]?.data.date },
    { path: tagsPath("notes"), lastmod: notes[0]?.data.date },
    ...posts.map((entry) => ({ path: entryPath(entry), lastmod: entry.data.date })),
    ...months.map((month) => ({ path: basePath(`notes/${month}/`), lastmod: groups.get(month)?.[0]?.data.date })),
    ...notes.map((entry) => ({ path: entryPath(entry), lastmod: entry.data.date })),
    ...tagsFor(posts).map(({ id, entries }) => ({ path: tagsPath("posts", id), lastmod: entries[0]?.data.date })),
    ...tagsFor(notes).map(({ id, entries }) => ({ path: tagsPath("notes", id), lastmod: entries[0]?.data.date }))
  ]
  const unique = new Map<string, string | undefined>()
  for (const { path, lastmod } of items) {
    if (!unique.has(path)) unique.set(path, lastmod)
  }
  const body = [...unique]
    .map(([path, lastmod]) => {
      const loc = `<loc>${escapeXml(new URL(path, origin).href)}</loc>`
      const mod = lastmod ? `<lastmod>${escapeXml(lastmod)}</lastmod>` : ""
      return `  <url>${loc}${mod}</url>`
    })
    .join("\n")
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + body + "\n</urlset>", {
    headers: { "Content-Type": "application/xml; charset=utf-8" }
  })
}
