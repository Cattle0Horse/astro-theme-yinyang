import type { APIRoute } from "astro"
import { extname } from "node:path"
import { basePath } from "../lib/content-format"
import { site } from "../site.config"

const iconTypes: Record<string, string> = {
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp"
}

export const GET: APIRoute = () => {
  const config = site.manifest === false ? {} : site.manifest
  const ext = extname(site.favicon).toLowerCase()
  const type = iconTypes[ext]
  const sizes = !site.customFavicon ? "200x200" : ext === ".svg" ? "any" : undefined
  const icon: Record<string, string> = { src: basePath(site.favicon) }
  if (type) icon.type = type
  if (sizes) icon.sizes = sizes
  const manifest = {
    name: config.name || site.title,
    short_name: config.shortName || site.title,
    description: site.description,
    lang: site.language,
    start_url: basePath(""),
    scope: basePath(""),
    display: config.display || "standalone",
    background_color: site.themeColor.light,
    theme_color: site.themeColor.light,
    icons: [icon]
  }
  return new Response(JSON.stringify(manifest, null, 2) + "\n", {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8" }
  })
}
