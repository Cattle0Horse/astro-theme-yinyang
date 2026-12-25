import type { APIRoute } from "astro"
import { basePath } from "../core/publishing/content-format"
import { site } from "../site.config"

export const GET: APIRoute = ({ site: astroSite }) => {
  const origin = astroSite ?? new URL("https://example.com")
  const config = site.robots === false ? {} : site.robots
  const disallow = config.disallow ?? [basePath("*/body.md"), basePath("404-articles.json")]
  const lines = ["User-agent: *", "Allow: /", ...disallow.map((path) => `Disallow: ${path}`)]
  const extra = config.extra?.trim()
  if (extra) lines.push(extra)
  if (site.sitemap) lines.push("", `Sitemap: ${new URL(basePath("sitemap.xml"), origin).href}`)
  return new Response(lines.join("\n") + "\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  })
}
