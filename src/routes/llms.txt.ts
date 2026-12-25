import type { APIRoute } from "astro"
import { entryPath, entryTitle, published } from "../core/publishing/content"
import { basePath } from "../core/publishing/content-format"
import { site } from "../site.config"

export const GET: APIRoute = async ({ site: astroSite }) => {
  const origin = astroSite ?? new URL("https://example.com")
  const posts = await published("posts")
  const sections: string[] = [`# ${site.title}`, "", `> ${site.description}`]
  if (posts.length > 0) {
    sections.push("", "## Blog", "")
    for (const post of posts) {
      const title = entryTitle(post)
      const path = entryPath(post) + (site.originalMarkdown ? "index.md" : "")
      const url = new URL(path, origin).href
      const description = post.data.description?.trim()
      const suffix = description && description !== title ? `: ${description}` : ""
      sections.push(`- [${title}](${url})${suffix}`)
    }
  }
  const links = [
    `- [Blog](${new URL(basePath(""), origin).href})`,
    `- [Notes](${new URL(basePath("notes/"), origin).href})`,
    `- [Blog RSS](${new URL(basePath("index.xml"), origin).href})`,
    `- [Notes RSS](${new URL(basePath("notes/index.xml"), origin).href})`
  ]
  if (site.sitemap) links.push(`- [Sitemap](${new URL(basePath("sitemap.xml"), origin).href})`)
  sections.push("", "## Sections & Feeds", "", ...links)
  return new Response(sections.join("\n") + "\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  })
}
