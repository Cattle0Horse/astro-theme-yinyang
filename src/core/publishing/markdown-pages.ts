import type { CollectionEntry } from "astro:content"
import { formatEntryMarkdown } from "../markdown/entry-source"
import { entryPath, entryTitle, noteCalendar, published, tagsFor, tagsPath, type Entry, type Section } from "./content"
import { basePath, dateParts, markdownPath } from "./content-format"
import { site } from "../../site.config"

const DEFAULT_ORIGIN = new URL("https://example.com")

export function siteOrigin(origin?: URL) {
  return origin ?? DEFAULT_ORIGIN
}

export function markdownResponse(content: string) {
  return new Response(content, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" }
  })
}

function absoluteUrl(path: string, origin: URL) {
  return new URL(path, origin).href.replaceAll("(", "%28").replaceAll(")", "%29")
}

function escapeLinkLabel(text: string) {
  return text
    .replace(/[\r\n]+/gu, " ")
    .replaceAll("[", "\\[")
    .replaceAll("]", "\\]")
    .trim()
}

function mdLink(label: string, path: string, origin: URL) {
  return `[${escapeLinkLabel(label)}](${absoluteUrl(path, origin)})`
}

export function entryMarkdown(raw: string, canonicalUrl: string, origin: URL, assetPrefix?: string, attachments?: readonly string[]) {
  if (!site.originalMarkdown) return raw
  const { frontmatter, indexNotice } = site.originalMarkdown
  const llmsUrl = site.llms || typeof indexNotice === "string" ? absoluteUrl(basePath("llms.txt"), origin) : undefined
  return formatEntryMarkdown(raw, {
    canonical: canonicalUrl,
    author: site.author,
    frontmatter,
    indexNotice,
    llmsUrl,
    assetPrefix,
    attachments
  })
}

function formatDate(value: string) {
  const { year, month, day, time } = dateParts(value)
  return time ? `${year}-${month}-${day} ${time}` : `${year}-${month}-${day}`
}

function formatEntryItem(entry: Entry, origin: URL) {
  const title = entryTitle(entry)
  const date = formatDate(entry.data.date)
  const link = mdLink(title, markdownPath(entryPath(entry)), origin)
  const description = entry.data.description?.replace(/\s+/gu, " ").trim()
  const summary = description && description !== title ? ` — ${description}` : ""
  const tags = entry.data.tags.length ? ` · ${entry.data.tags.map((tag) => `#${tag}`).join(" ")}` : ""
  return `- ${date} · ${link}${summary}${tags}`
}

function appendGroupedPosts(lines: string[], entries: readonly CollectionEntry<"posts">[], origin: URL) {
  if (!entries.length) {
    lines.push("", "暂无内容")
    return
  }
  const groups = Map.groupBy(entries, (entry) => dateParts(entry.data.date).year)
  for (const [year, group] of groups) {
    lines.push("", `## ${year}`, "")
    for (const entry of group) lines.push(formatEntryItem(entry, origin))
  }
}

export async function homeMarkdown(origin: URL) {
  const posts = await published("posts")
  const nav = [
    `- ${mdLink("Notes", markdownPath(basePath("notes/")), origin)}`,
    `- ${mdLink("Blog 标签", markdownPath(tagsPath("posts")), origin)}`,
    `- ${mdLink("Notes 标签", markdownPath(tagsPath("notes")), origin)}`,
    `- ${mdLink("Blog RSS", basePath("index.xml"), origin)}`,
    `- ${mdLink("Notes RSS", basePath("notes/index.xml"), origin)}`
  ]
  if (site.sitemap) nav.push(`- ${mdLink("Sitemap", basePath("sitemap.xml"), origin)}`)
  if (site.llms) nav.push(`- ${mdLink("LLMs", basePath("llms.txt"), origin)}`)
  const lines = [`# ${site.title}`, "", `> ${site.description}`, "", ...nav]
  appendGroupedPosts(lines, posts, origin)
  return lines.join("\n") + "\n"
}

export async function tagIndexMarkdown(section: Section, origin: URL) {
  const tags = tagsFor(await published(section))
  const title = section === "notes" ? "Notes 标签" : "Blog 标签"
  const nav = [section === "notes" ? mdLink("Notes", markdownPath(basePath("notes/")), origin) : mdLink("Blog 首页", markdownPath(basePath("")), origin)]
  if (site.llms) nav.push(mdLink("LLMs", basePath("llms.txt"), origin))
  const lines = [`# ${title}`, "", `返回 ${nav.join(" · ")}`]
  if (!tags.length) {
    lines.push("", "暂无标签")
  } else {
    lines.push("")
    for (const { id, label, entries } of tags) {
      lines.push(`- ${mdLink("#" + label, markdownPath(tagsPath(section, id)), origin)} (${entries.length})`)
    }
  }
  return lines.join("\n") + "\n"
}

export function blogTagMarkdown(label: string, entries: readonly CollectionEntry<"posts">[], origin: URL) {
  const links = [mdLink("Blog 标签", markdownPath(tagsPath("posts")), origin), mdLink("Blog 首页", markdownPath(basePath("")), origin)]
  if (site.llms) links.push(mdLink("LLMs", basePath("llms.txt"), origin))
  const lines = [`# #${label}`, "", `返回 ${links.join(" · ")}`]
  appendGroupedPosts(lines, entries, origin)
  return lines.join("\n") + "\n"
}

export async function notesHomeMarkdown(origin: URL) {
  const notes = await published("notes")
  const { months, groups } = noteCalendar(notes)
  const nav = [
    `- ${mdLink("Blog 首页", markdownPath(basePath("")), origin)}`,
    `- ${mdLink("Notes 标签", markdownPath(tagsPath("notes")), origin)}`,
    `- ${mdLink("Notes RSS", basePath("notes/index.xml"), origin)}`
  ]
  if (site.llms) nav.push(`- ${mdLink("LLMs", basePath("llms.txt"), origin)}`)
  const lines = ["# Notes", "", ...nav]
  if (!months.length) {
    lines.push("", "暂无内容")
    return lines.join("\n") + "\n"
  }
  lines.push("", "## 月份归档", "")
  for (const month of months) {
    const count = groups.get(month)?.length ?? 0
    lines.push(`- ${mdLink(month, markdownPath(basePath(`notes/${month}/`)), origin)} (${count})`)
  }
  const latest = months[0]!
  lines.push("", `## ${latest}`, "")
  for (const entry of groups.get(latest) ?? []) lines.push(formatEntryItem(entry, origin))
  return lines.join("\n") + "\n"
}

export function notesMonthMarkdown(month: string, months: readonly string[], entries: readonly CollectionEntry<"notes">[], origin: URL) {
  const current = months.indexOf(month)
  const newer = current > 0 ? months[current - 1] : undefined
  const older = current >= 0 && current < months.length - 1 ? months[current + 1] : undefined
  const nav = [mdLink("Notes", markdownPath(basePath("notes/")), origin), mdLink("Notes 标签", markdownPath(tagsPath("notes")), origin)]
  if (newer) nav.push(mdLink(`较新月份 ${newer}`, markdownPath(basePath(`notes/${newer}/`)), origin))
  if (older) nav.push(mdLink(`更早月份 ${older}`, markdownPath(basePath(`notes/${older}/`)), origin))
  if (site.llms) nav.push(mdLink("LLMs", basePath("llms.txt"), origin))
  const lines = [`# Notes · ${month}`, "", nav.join(" · "), ""]
  for (const entry of entries) lines.push(formatEntryItem(entry, origin))
  return lines.join("\n") + "\n"
}

export function notesTagMarkdown(label: string, root: string, entries: readonly CollectionEntry<"notes">[], current: number, total: number, origin: URL) {
  const title = current > 1 ? `#${label}（第 ${current} 页）` : `#${label}`
  const links = [mdLink("Notes 标签", markdownPath(tagsPath("notes")), origin), mdLink("Notes", markdownPath(basePath("notes/")), origin)]
  if (site.llms) links.push(mdLink("LLMs", basePath("llms.txt"), origin))
  const lines = [`# ${title}`, "", `返回 ${links.join(" · ")}`]
  if (total > 1) {
    const pagePath = (page: number) => markdownPath(page === 1 ? root : `${root}page/${page}/`)
    const pagination: string[] = []
    if (current > 1) pagination.push(mdLink("上一页", pagePath(current - 1), origin))
    pagination.push(`第 ${current} / ${total} 页`)
    if (current < total) pagination.push(mdLink("下一页", pagePath(current + 1), origin))
    lines.push("", pagination.join(" · "))
  }
  const groups = Map.groupBy(entries, (entry) => {
    const { year, month } = dateParts(entry.data.date)
    return `${year}-${month}`
  })
  for (const [month, group] of groups) {
    lines.push("", `## ${month}`, "")
    for (const entry of group) lines.push(formatEntryItem(entry, origin))
  }
  return lines.join("\n") + "\n"
}
