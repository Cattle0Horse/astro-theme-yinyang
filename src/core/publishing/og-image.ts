import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { extname, isAbsolute, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import type satoriFn from "satori"
import type { SatoriOptions } from "satori"
import type { Resvg as ResvgClass } from "@resvg/resvg-js"
import type subsetFontFn from "subset-font"
import logo from "../../assets/logo.png?inline"
import { cachedBinary, hasCachedBinary, pruneCacheNamespace, resolveBuildCacheDir } from "./build-cache"
import { entryTitle, type Entry } from "./content"
import { basePath, dateParts } from "./content-format"
import { site } from "../../site.config"

interface OgDeps {
  satori: string
  subsetFont: string
  resvg: string
  fontRegular: string
  fontMedium: string
}

interface OgRuntime {
  satori: typeof satoriFn
  subsetFont: typeof subsetFontFn
  Resvg: typeof ResvgClass
}

declare const __YINYANG_OG_DEPS__: OgDeps | undefined
declare const __YINYANG_PUBLIC_DIR__: string | undefined

const OG_LOGO_TYPES: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml"
}

function resolveCustomOgLogo(): string | undefined {
  const publicDir = typeof __YINYANG_PUBLIC_DIR__ !== "undefined" ? __YINYANG_PUBLIC_DIR__ : resolve(process.cwd(), "public")
  for (const candidate of [site.favicon, site.appleTouchIcon]) {
    if (!candidate || /^[a-z][a-z0-9+.-]*:/iu.test(candidate) || candidate.startsWith("//")) continue
    const cleaned = candidate.split(/[?#]/u, 1)[0].replace(/^\/+/u, "")
    const mime = OG_LOGO_TYPES[extname(cleaned).toLowerCase()]
    if (!mime) continue
    const fullPath = resolve(publicDir, cleaned)
    const rel = relative(publicDir, fullPath)
    if (!rel || rel.startsWith("..") || isAbsolute(rel)) continue
    try {
      return `data:${mime};base64,${readFileSync(fullPath).toString("base64")}`
    } catch {
      continue
    }
  }
  return undefined
}

const ogLogo = site.customFavicon ? resolveCustomOgLogo() : logo

export interface OgSiteCard {
  kind: "site"
  title: string
  description: string
  host: string
}

export interface OgEntryCard {
  kind: "entry"
  section: "Blog" | "Notes"
  title: string
  description?: string
  date: string
  tags: readonly string[]
  siteTitle: string
  host: string
}

export type OgCardData = OgSiteCard | OgEntryCard

type FontBuffers = { regular: Buffer; medium: Buffer }

const WIDTH = 1200
const HEIGHT = 630
const ASCII_PRINTABLE = Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index)).join("")
const PICTOGRAPH_RE = /[\p{Extended_Pictographic}\uFE0E\uFE0F\u200D]/gu
const COLORS = {
  paper: site.themeColor.light,
  ink: "#18181b",
  secondary: "#52525b",
  muted: "#686e79",
  rule: "#e4e4e7",
  accent: site.defaultPaletteColor
}

let runtime: Promise<OgRuntime> | undefined
let rawFonts: Promise<FontBuffers> | undefined
let cachedFonts: { chars: string; buffers: FontBuffers } | undefined

function resolveDeps(): OgDeps {
  if (typeof __YINYANG_OG_DEPS__ !== "undefined") return __YINYANG_OG_DEPS__
  return {
    satori: import.meta.resolve("satori"),
    subsetFont: import.meta.resolve("subset-font"),
    resvg: fileURLToPath(import.meta.resolve("@resvg/resvg-js")),
    fontRegular: fileURLToPath(import.meta.resolve("@zf-web-font/opposans/OPPOSans-Regular.woff2")),
    fontMedium: fileURLToPath(import.meta.resolve("@zf-web-font/opposans/OPPOSans-Medium.woff2"))
  }
}

function loadRuntime(): Promise<OgRuntime> {
  runtime ??= (async () => {
    const deps = resolveDeps()
    const [satoriMod, subsetMod] = await Promise.all([
      import(/* @vite-ignore */ deps.satori) as Promise<{ default?: typeof satoriFn }>,
      import(/* @vite-ignore */ deps.subsetFont) as Promise<{ default?: typeof subsetFontFn }>
    ])
    const { Resvg } = createRequire(import.meta.url)(deps.resvg) as { Resvg: typeof ResvgClass }
    return {
      satori: satoriMod.default ?? (satoriMod as unknown as typeof satoriFn),
      subsetFont: subsetMod.default ?? (subsetMod as unknown as typeof subsetFontFn),
      Resvg
    }
  })()
  return runtime
}

export function ogSlugForEntry(entry: Entry) {
  return `${entry.collection}/${entry.id}`
}

export function ogPathForEntry(entry: Entry) {
  return `og/${entry.collection}/${entry.id.split("/").map(encodeURIComponent).join("/")}.png`
}

export function siteOgCard(origin: URL, base: string): OgSiteCard {
  return { kind: "site", title: site.title, description: site.description, host: ogHostLabel(origin, base) }
}

export function entryOgCard(entry: Entry, origin: URL, base: string): OgEntryCard {
  const { year, month, day } = dateParts(entry.data.date)
  return {
    kind: "entry",
    section: entry.collection === "posts" ? "Blog" : "Notes",
    title: entryTitle(entry),
    description: entry.data.description,
    date: `${year}.${month}.${day}`,
    tags: entry.data.tags,
    siteTitle: site.title,
    host: ogHostLabel(origin, base)
  }
}

const OG_CACHE_VERSION = "v1"

function ogCardDigest(card: OgCardData) {
  return createHash("sha256")
    .update(JSON.stringify({ card, colors: COLORS, logo: ogLogo ?? "" }))
    .digest("hex")
}

export function ogCardVersion(card: OgCardData) {
  return ogCardDigest(card).slice(0, 10)
}

function ogCacheFilename(card: OgCardData) {
  return (
    createHash("sha256")
      .update(`${OG_CACHE_VERSION}:${ogCardDigest(card)}`)
      .digest("hex")
      .slice(0, 32) + ".png"
  )
}

export function ogUrlForSite(origin: URL, base: string) {
  const url = new URL(basePath("og/site.png"), origin)
  url.searchParams.set("v", ogCardVersion(siteOgCard(origin, base)))
  return url.href
}

export function ogUrlForEntry(entry: Entry, origin: URL, base: string) {
  const url = new URL(basePath(ogPathForEntry(entry)), origin)
  url.searchParams.set("v", ogCardVersion(entryOgCard(entry, origin, base)))
  return url.href
}

export function sanitizeOgText(value: string) {
  return value.replace(PICTOGRAPH_RE, "").replace(/\s+/gu, " ").trim()
}

export function truncateOgText(value: string, maxLength: number) {
  const chars = [...value]
  if (chars.length <= maxLength) return value
  return (
    chars
      .slice(0, maxLength - 1)
      .join("")
      .trimEnd() + "…"
  )
}

export function ogHostLabel(origin: URL, base: string) {
  const normalizedBase = base.replace(/\/$/u, "")
  return origin.host + normalizedBase
}

function collectCardText(card: OgCardData) {
  if (card.kind === "site") return card.title + card.description + card.host
  return card.section + card.title + (card.description ?? "") + card.date + card.tags.join("") + card.siteTitle + card.host
}

async function loadRawFonts(): Promise<FontBuffers> {
  rawFonts ??= (async () => {
    const deps = resolveDeps()
    const [regular, medium] = await Promise.all([readFile(deps.fontRegular), readFile(deps.fontMedium)])
    return { regular, medium }
  })()
  return rawFonts
}

async function subsetBuffers(text: string): Promise<FontBuffers> {
  const [{ subsetFont }, source] = await Promise.all([loadRuntime(), loadRawFonts()])
  const [regular, medium] = await Promise.all([subsetFont(source.regular, text, { targetFormat: "sfnt" }), subsetFont(source.medium, text, { targetFormat: "sfnt" })])
  return { regular: Buffer.from(regular), medium: Buffer.from(medium) }
}

export async function prepareOgFonts(texts: readonly string[]) {
  const chars = [...new Set(ASCII_PRINTABLE + "·#…" + texts.join(""))].join("")
  cachedFonts = { chars, buffers: await subsetBuffers(chars) }
}

async function fontsForCard(card: OgCardData): Promise<SatoriOptions["fonts"]> {
  const needed = ASCII_PRINTABLE + "·#…" + collectCardText(card)
  if (!cachedFonts) {
    await prepareOgFonts([needed])
  } else {
    const known = new Set(cachedFonts.chars)
    const missing = [...needed].filter((char) => !known.has(char))
    if (missing.length > 0) {
      await prepareOgFonts([cachedFonts.chars + missing.join("")])
    }
  }
  return [
    { name: "OPPO Sans", data: cachedFonts!.buffers.regular, weight: 400, style: "normal" },
    { name: "OPPO Sans", data: cachedFonts!.buffers.medium, weight: 500, style: "normal" }
  ]
}

function entryTitleSize(title: string) {
  const length = [...title].length
  if (length <= 22) return 56
  if (length <= 42) return 48
  return 42
}

function buildSiteCard(card: OgSiteCard) {
  const title = truncateOgText(sanitizeOgText(card.title), 40)
  const description = truncateOgText(sanitizeOgText(card.description), 100)
  return {
    type: "div",
    props: {
      style: {
        width: WIDTH,
        height: HEIGHT,
        display: "flex",
        flexDirection: "column",
        backgroundColor: COLORS.paper,
        color: COLORS.ink,
        fontFamily: "OPPO Sans"
      },
      children: [
        { type: "div", props: { style: { width: "100%", height: 8, backgroundColor: COLORS.accent } } },
        {
          type: "div",
          props: {
            style: {
              flex: 1,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              padding: "68px 72px 56px"
            },
            children: [
              {
                type: "div",
                props: {
                  style: { display: "flex", flexDirection: "column", justifyContent: "center", flex: 1 },
                  children: [
                    ...(ogLogo
                      ? [
                          {
                            type: "img",
                            props: {
                              src: ogLogo,
                              width: 56,
                              height: 56,
                              style: { borderRadius: 12, marginBottom: 32 }
                            }
                          }
                        ]
                      : []),
                    {
                      type: "div",
                      props: {
                        style: { fontSize: 64, fontWeight: 500, lineHeight: 1.25, color: COLORS.ink },
                        children: title
                      }
                    },
                    ...(description
                      ? [
                          {
                            type: "div",
                            props: {
                              style: { fontSize: 30, fontWeight: 400, lineHeight: 1.5, color: COLORS.secondary, marginTop: 22 },
                              children: description
                            }
                          }
                        ]
                      : [])
                  ]
                }
              },
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    borderTop: `1px solid ${COLORS.rule}`,
                    paddingTop: 26,
                    fontSize: 22,
                    fontWeight: 400,
                    color: COLORS.muted
                  },
                  children: [
                    { type: "span", props: { children: card.host } },
                    { type: "span", props: { style: { color: COLORS.accent, fontWeight: 500 }, children: "Blog · Notes" } }
                  ]
                }
              }
            ]
          }
        }
      ]
    }
  }
}

function buildEntryCard(card: OgEntryCard) {
  const title = truncateOgText(sanitizeOgText(card.title), 72) || sanitizeOgText(card.siteTitle)
  const rawDescription = card.description ? sanitizeOgText(card.description) : ""
  const description = rawDescription && rawDescription !== title ? truncateOgText(rawDescription, 110) : ""
  const tags = card.tags.map(sanitizeOgText).filter(Boolean).slice(0, 4)
  const metaChildren = [
    { type: "span", props: { style: { color: COLORS.accent, fontWeight: 500 }, children: card.section } },
    { type: "span", props: { style: { color: COLORS.muted }, children: "·" } },
    { type: "span", props: { style: { color: COLORS.muted }, children: card.date } },
    ...tags.map((tag) => ({ type: "span", props: { style: { color: COLORS.muted, marginLeft: 12 }, children: `#${tag}` } }))
  ]
  const footerLeftChildren = [
    ...(ogLogo
      ? [
          {
            type: "img",
            props: {
              src: ogLogo,
              width: 34,
              height: 34,
              style: { borderRadius: 8, marginRight: 14 }
            }
          }
        ]
      : []),
    { type: "span", props: { style: { fontSize: 24, fontWeight: 500, color: COLORS.ink }, children: sanitizeOgText(card.siteTitle) } }
  ]

  return {
    type: "div",
    props: {
      style: {
        width: WIDTH,
        height: HEIGHT,
        display: "flex",
        flexDirection: "column",
        backgroundColor: COLORS.paper,
        color: COLORS.ink,
        fontFamily: "OPPO Sans"
      },
      children: [
        { type: "div", props: { style: { width: "100%", height: 8, backgroundColor: COLORS.accent } } },
        {
          type: "div",
          props: {
            style: {
              flex: 1,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              padding: "56px 72px 48px"
            },
            children: [
              {
                type: "div",
                props: {
                  style: { display: "flex", alignItems: "center", gap: 14, fontSize: 22, fontWeight: 400 },
                  children: metaChildren
                }
              },
              {
                type: "div",
                props: {
                  style: { display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, paddingBlock: 24 },
                  children: [
                    {
                      type: "div",
                      props: {
                        style: { fontSize: entryTitleSize(title), fontWeight: 500, lineHeight: 1.35, color: COLORS.ink },
                        children: title
                      }
                    },
                    ...(description
                      ? [
                          {
                            type: "div",
                            props: {
                              style: { fontSize: 26, fontWeight: 400, lineHeight: 1.55, color: COLORS.secondary, marginTop: 22 },
                              children: description
                            }
                          }
                        ]
                      : [])
                  ]
                }
              },
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    borderTop: `1px solid ${COLORS.rule}`,
                    paddingTop: 24
                  },
                  children: [
                    {
                      type: "div",
                      props: { style: { display: "flex", alignItems: "center" }, children: footerLeftChildren }
                    },
                    {
                      type: "span",
                      props: { style: { fontSize: 22, fontWeight: 400, color: COLORS.muted }, children: card.host }
                    }
                  ]
                }
              }
            ]
          }
        }
      ]
    }
  }
}

function collectSanitizedCardText(card: OgCardData) {
  if (card.kind === "site") return sanitizeOgText(card.title) + sanitizeOgText(card.description) + card.host
  return (
    card.section + sanitizeOgText(card.title) + sanitizeOgText(card.description ?? "") + card.date + card.tags.map(sanitizeOgText).join("") + sanitizeOgText(card.siteTitle) + card.host
  )
}

export async function prepareOgBuild(cards: readonly OgCardData[], cacheDir = resolveBuildCacheDir()) {
  const keyed = cards.map((card) => ({ card, filename: ogCacheFilename(card) }))
  await pruneCacheNamespace(cacheDir, "yinyang-og", new Set(keyed.map(({ filename }) => filename)))
  const misses = (await Promise.all(keyed.map(async ({ card, filename }) => ((await hasCachedBinary(cacheDir, "yinyang-og", filename)) ? null : card)))).filter(
    (card): card is OgCardData => card !== null
  )
  // Skip loading and subsetting fonts entirely when every OG card hits the disk cache.
  if (misses.length > 0) await prepareOgFonts(misses.map(collectSanitizedCardText))
}

export async function renderOgPng(card: OgCardData, cacheDir = resolveBuildCacheDir()): Promise<Uint8Array> {
  return cachedBinary(cacheDir, "yinyang-og", ogCacheFilename(card), async () => {
    const [{ satori, Resvg }, fonts] = await Promise.all([loadRuntime(), fontsForCard(card)])
    const tree = card.kind === "site" ? buildSiteCard(card) : buildEntryCard(card)
    const svg = await satori(tree as Parameters<typeof satori>[0], {
      width: WIDTH,
      height: HEIGHT,
      fonts,
      loadAdditionalAsset: async () => ""
    })
    return new Resvg(svg, { fitTo: { mode: "width", value: WIDTH } }).render().asPng()
  })
}
