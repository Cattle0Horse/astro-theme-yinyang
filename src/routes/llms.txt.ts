import type { APIRoute } from "astro"
import { entryPath, entryTitle, published, tagsPath } from "../core/publishing/content"
import { basePath, markdownPath } from "../core/publishing/content-format"
import { site } from "../site.config"

export const GET: APIRoute = async ({ site: astroSite }) => {
  const origin = astroSite ?? new URL("https://example.com")
  const posts = await published("posts")
  const target = (path: string) => (site.originalMarkdown ? markdownPath(path) : path)
  const sections: string[] = [`# ${site.title}`, "", `> ${site.description}`]
  if (posts.length > 0) {
    sections.push("", "## Blog", "")
    for (const post of posts) {
      const title = entryTitle(post)
      const url = new URL(target(entryPath(post)), origin).href
      const description = post.data.description?.trim()
      const suffix = description && description !== title ? `: ${description}` : ""
      sections.push(`- [${title}](${url})${suffix}`)
    }
  }
  const links = [
    `- [Blog](${new URL(target(basePath("")), origin).href})`,
    `- [Blog 标签](${new URL(target(tagsPath("posts")), origin).href})`,
    `- [Notes](${new URL(target(basePath("notes/")), origin).href})`,
    `- [Notes 标签](${new URL(target(tagsPath("notes")), origin).href})`,
    `- [Blog RSS](${new URL(basePath("index.xml"), origin).href})`,
    `- [Notes RSS](${new URL(basePath("notes/index.xml"), origin).href})`
  ]
  if (site.sitemap) links.push(`- [Sitemap](${new URL(basePath("sitemap.xml"), origin).href})`)
  sections.push("", "## Sections & Feeds", "", ...links)
  return new Response(sections.join("\n") + "\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  })
}
