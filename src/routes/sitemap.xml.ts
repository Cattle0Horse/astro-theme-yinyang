import type { APIRoute } from "astro"
import { entryPath, noteCalendar, published, tagsFor, tagsPath, type Entry } from "../core/publishing/content"
import { basePath } from "../core/publishing/content-format"

const escapeXml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;")

function entryLastmod(entry: Entry) {
  return entry.data.updated ?? entry.data.date
}

function latestLastmod(entries: readonly Entry[]) {
  let latest: string | undefined
  let latestTime = -Infinity
  for (const entry of entries) {
    const value = entryLastmod(entry)
    const time = Date.parse(value)
    if (time > latestTime) {
      latestTime = time
      latest = value
    }
  }
  return latest
}

export const GET: APIRoute = async ({ site }) => {
  const origin = site ?? new URL("https://example.com")
  const posts = await published("posts")
  const notes = await published("notes")
  const { months, groups } = noteCalendar(notes)
  const items: { path: string; lastmod?: string }[] = [
    { path: basePath(""), lastmod: latestLastmod(posts) },
    { path: basePath("notes/"), lastmod: latestLastmod(notes) },
    { path: tagsPath("posts"), lastmod: latestLastmod(posts) },
    { path: tagsPath("notes"), lastmod: latestLastmod(notes) },
    ...posts.map((entry) => ({ path: entryPath(entry), lastmod: entryLastmod(entry) })),
    ...months.map((month) => ({ path: basePath(`notes/${month}/`), lastmod: latestLastmod(groups.get(month) ?? []) })),
    ...notes.map((entry) => ({ path: entryPath(entry), lastmod: entryLastmod(entry) })),
    ...tagsFor(posts).map(({ id, entries }) => ({ path: tagsPath("posts", id), lastmod: latestLastmod(entries) })),
    ...tagsFor(notes).map(({ id, entries }) => ({ path: tagsPath("notes", id), lastmod: latestLastmod(entries) }))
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
