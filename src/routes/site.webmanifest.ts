import type { APIRoute } from "astro"
import { extname } from "node:path"
import logo from "../assets/logo.png?inline"
import { basePath } from "../core/publishing/content-format"
import { site } from "../site.config"

const iconTypes: Record<string, string> = {
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp"
}

const defaultIconSize = (() => {
  const png = Buffer.from(logo.split(",", 2)[1], "base64")
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`
})()

export const GET: APIRoute = () => {
  const ext = extname(site.favicon).toLowerCase()
  const type = iconTypes[ext]
  const sizes = !site.customFavicon ? defaultIconSize : ext === ".svg" ? "any" : undefined
  const icon: Record<string, string> = { src: basePath(site.favicon) }
  if (type) icon.type = type
  if (sizes) icon.sizes = sizes
  const manifest = {
    name: site.title,
    short_name: site.title,
    description: site.description,
    lang: site.language,
    start_url: basePath(""),
    scope: basePath(""),
    display: "standalone",
    background_color: site.themeColor.light,
    theme_color: site.themeColor.light,
    icons: [icon]
  }
  return new Response(JSON.stringify(manifest, null, 2) + "\n", {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8" }
  })
}
