import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { extname, resolve } from "node:path"
import rss from "@astrojs/rss"
import { entryPath, entryTitle, published } from "./content"
import type { Entry, Section } from "./content"
import { basePath } from "./content-format"
import { publishedAttachments } from "./attachments"
import { entryMarkdown, siteOrigin } from "./markdown-pages"
import { site } from "../../site.config"

const types: Record<string, string> = {
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8"
}

const escapeXml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;")

export async function feed(section: Section, origin: URL) {
  const entries = await published(section)
  const selfUrl = new URL(basePath(section === "notes" ? "notes/index.xml" : "index.xml"), origin).href
  return rss({
    site: new URL(basePath(section === "notes" ? "notes/" : ""), origin),
    title: section === "notes" ? site.title + " · Notes" : site.title,
    description: site.description,
    xmlns: { atom: "http://www.w3.org/2005/Atom" },
    stylesheet: basePath("rss.xsl"),
    customData: `<language>${escapeXml(site.language)}</language><atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml"/>`,
    items: entries.map((entry) => {
      const title = entryTitle(entry)
      return {
        title,
        description: entry.data.description || title,
        link: new URL(entryPath(entry), origin).href,
        pubDate: new Date(entry.data.date),
        categories: entry.data.tags
      }
    })
  })
}

type StaticAsset = { file: string } | { body: string } | { markdown: { file: string; path: string } }

export async function staticFiles() {
  const paths = new Map<string, { params: { section: Section; asset: string }; props: { source: StaticAsset } }>()
  const entries = [...(await published("posts")), ...(await published("notes"))]
  for (const entry of entries) {
    if (entry.body) add(entry, "body.md", { body: entry.body })
    if (!entry.filePath) continue
    const source = resolve(entry.filePath)
    if (site.originalMarkdown) add(entry, "index.md", { markdown: { file: source, path: entryPath(entry) } })
    for (const { path, file } of (await publishedAttachments(entry)).values()) {
      add(entry, path, { file })
    }
  }
  return [...paths.values()]

  function add(entry: Entry, name: string, source: StaticAsset) {
    const asset = entry.id + "/" + name
    const key = entry.collection + "/" + asset
    const existing = paths.get(key)
    if (existing && !("file" in existing.props.source && "file" in source && existing.props.source.file === source.file)) throw new Error("Conflicting static resource: " + key)
    paths.set(key, { params: { section: entry.collection, asset }, props: { source } })
  }
}

interface SharpInstance {
  png(options: { compressionLevel: number; adaptiveFiltering: boolean; effort: number }): { toBuffer(): Promise<Buffer> }
  jpeg(options: { mozjpeg: boolean; quality: number }): { toBuffer(): Promise<Buffer> }
}

type SharpFactory = (input: Buffer) => SharpInstance

let sharpLoader: SharpFactory | null | undefined
const optimizedAssets = new Map<string, Promise<Uint8Array>>()

function loadSharp() {
  if (sharpLoader !== undefined) return sharpLoader
  try {
    const astroRequire = createRequire(import.meta.resolve("astro/package.json"))
    sharpLoader = astroRequire("sharp") as SharpFactory
  } catch {
    sharpLoader = null
  }
  return sharpLoader
}

async function optimizeImage(file: string, ext: string): Promise<Uint8Array> {
  const raw = await readFile(file)
  if (import.meta.env.DEV || (ext !== ".png" && ext !== ".jpg" && ext !== ".jpeg")) return new Uint8Array(raw)
  const sharp = loadSharp()
  if (!sharp) return new Uint8Array(raw)
  try {
    const optimized =
      ext === ".png" ? await sharp(raw).png({ compressionLevel: 9, adaptiveFiltering: true, effort: 10 }).toBuffer() : await sharp(raw).jpeg({ mozjpeg: true, quality: 92 }).toBuffer()
    return new Uint8Array(optimized.length < raw.length ? optimized : raw)
  } catch {
    return new Uint8Array(raw)
  }
}

export async function staticResponse(source: StaticAsset, origin?: URL) {
  if ("body" in source) return new Response(source.body, { headers: { "Content-Type": types[".md"] } })
  if ("markdown" in source) {
    const resolvedOrigin = siteOrigin(origin)
    const raw = await readFile(source.markdown.file, "utf8")
    const canonical = new URL(source.markdown.path, resolvedOrigin).href
    return new Response(entryMarkdown(raw, canonical, resolvedOrigin), { headers: { "Content-Type": types[".md"] } })
  }
  const { file } = source
  const ext = extname(file).toLowerCase()
  const contentType = types[ext] ?? "application/octet-stream"
  if (import.meta.env.DEV || (ext !== ".png" && ext !== ".jpg" && ext !== ".jpeg")) {
    return new Response(new Uint8Array(await readFile(file)), { headers: { "Content-Type": contentType } })
  }
  let cached = optimizedAssets.get(file)
  if (!cached) {
    cached = optimizeImage(file, ext)
    optimizedAssets.set(file, cached)
  }
  return new Response(new Uint8Array(await cached), { headers: { "Content-Type": contentType } })
}
