import { createHash } from "node:crypto"
import { glob, mkdir, readFile, writeFile } from "node:fs/promises"
import { availableParallelism } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { fromHtml } from "hast-util-from-html"
import type { Element, RootContent } from "hast"
import subsetFont from "subset-font"
import { cachedBinary, pruneCacheNamespace } from "./build-cache.ts"

interface FontShard {
  file: string
  ranges: [number, number][]
}

interface FontSource {
  buffer: Buffer
  hash: string
}

interface FontCacheContext {
  cacheDir?: string
  usedFiles: Set<string>
}

interface CollectState {
  notePage: boolean
  domain: "ui" | "prose" | "code"
  uiWeight: "regular" | "medium" | "bold"
  uiExtra: boolean
  inHeaderMenu: boolean
  inEntryName: boolean
  proseStrong: boolean
}

const sourceBuffers = new Map<string, Promise<FontSource>>()
const proseClasses = new Set(["reading", "note-entry-title", "article-title", "brief-excerpt"])
const uiOverrideClasses = new Set(["code-actions", "code-fold", "code-fold-button", "code-language", "loading-failed"])
const uiMediumClasses = new Set(["header-link", "header-menu-toggle", "timeline-heading", "note-entry-time", "day-mark", "month-grip"])
const uiBoldClasses = new Set(["site-name", "section-title", "toc-heading", "code-language"])
const uiExtraClasses = new Set(["toc-links", "entry-name", "tag-link", "note-source", "not-found", "section-title", "code-language"])
const strongTags = new Set(["strong", "b", "th", "dt"])
const proseHeadingTags = new Set(["h1", "h2", "h3", "h4", "h5"])
// Characters injected dynamically into visible UI controls/tooltips by client scripts.
const dynamicUiRegular = "正在复制已复制复制失败收起代码展开全部行隐藏行号关闭自动换行浅色深色跟随系统当前切换为重试直接打开暂时无法载入正在重试点击重试年月关闭缩放"
const dynamicUiMedium = "月"
const maxConcurrency = Math.max(1, Math.min(8, availableParallelism()))

function readSource(source: URL) {
  const key = source.href
  let pending = sourceBuffers.get(key)
  if (!pending) {
    pending = readFile(source).then((buffer) => ({
      buffer,
      hash: createHash("sha256").update(buffer).digest("hex").slice(0, 16)
    }))
    sourceBuffers.set(key, pending)
  }
  return pending
}

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = Array.from<R>({ length: items.length })
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index]!, index)
    }
  })
  await Promise.all(workers)
  return results
}

function formatUnicodeRange(codes: Iterable<number>): string {
  const sorted = [...new Set(codes)].sort((a, b) => a - b)
  if (!sorted.length) return ""
  const ranges: string[] = []
  let start = sorted[0]!
  let prev = start
  for (let i = 1; i < sorted.length; i++) {
    const code = sorted[i]!
    if (code === prev + 1) {
      prev = code
      continue
    }
    ranges.push(start === prev ? "U+" + start.toString(16) : "U+" + start.toString(16) + "-" + prev.toString(16))
    start = prev = code
  }
  ranges.push(start === prev ? "U+" + start.toString(16) : "U+" + start.toString(16) + "-" + prev.toString(16))
  return ranges.join(",")
}

async function saveSubset(output: string, source: URL, codes: number[], cache: FontCacheContext) {
  // Sort and deduplicate codepoints so async HTML scanning still yields stable cache keys.
  const sorted = [...new Set(codes)].sort((a, b) => a - b)
  const { buffer, hash } = await readSource(source)
  const cacheFile =
    createHash("sha256")
      .update(`v1:${hash}:${sorted.join(",")}`)
      .digest("hex")
      .slice(0, 32) + ".woff2"
  cache.usedFiles.add(cacheFile)
  const font = await cachedBinary(cache.cacheDir, "yinyang-fonts", cacheFile, async () => {
    const subset = await subsetFont(buffer, String.fromCodePoint(...sorted), { targetFormat: "woff2", preserveNameIds: [0, 13, 14] })
    return new Uint8Array(subset)
  })
  const name = createHash("sha256").update(font).digest("hex").slice(0, 16) + ".woff2"
  await writeFile(join(output, name), font)
  return name
}

function addText(target: Set<number>, text: string) {
  for (const char of text) target.add(char.codePointAt(0)!)
}

function parseShards(css: string): FontShard[] {
  const shards: FontShard[] = []
  for (const [, file, rawRanges] of css.matchAll(/url\("\.\/(\d+\.woff2)"\)[^}]*unicode-range:([^;}]+)/gu)) {
    const ranges: [number, number][] = []
    for (const range of rawRanges.split(",")) {
      const [first, last = first] = range
        .trim()
        .slice(2)
        .split("-")
        .map((hex) => parseInt(hex, 16))
      ranges.push([first, last])
    }
    shards.push({ file, ranges })
  }
  return shards
}

function partitionByShards(codes: Iterable<number>, shards: readonly FontShard[]) {
  const buckets = new Map<string, number[]>()
  const fallback: number[] = []
  for (const code of codes) {
    let matched = false
    for (const shard of shards) {
      if (shard.ranges.some(([first, last]) => code >= first && code <= last)) {
        let bucket = buckets.get(shard.file)
        if (!bucket) {
          bucket = []
          buckets.set(shard.file, bucket)
        }
        bucket.push(code)
        matched = true
        break
      }
    }
    if (!matched) fallback.push(code)
  }
  return [
    ...shards.flatMap((shard) => {
      const bucket = buckets.get(shard.file)
      return bucket?.length ? [bucket] : []
    }),
    ...(fallback.length ? [fallback] : [])
  ]
}

function hasAnyClass(classes: readonly string[], targets: ReadonlySet<string>) {
  return classes.some((name) => targets.has(name))
}

async function collectCharacters(root: string) {
  // Always cover printable ASCII, including text generated by browser controls.
  const ascii = Array.from({ length: 95 }, (_, i) => 32 + i)
  const uiCoreRegular = new Set<number>(ascii)
  const uiCoreMedium = new Set<number>(ascii)
  const uiCoreBold = new Set<number>(ascii)
  const uiExtraRegular = new Set<number>()
  const uiExtraMedium = new Set<number>()
  const uiExtraBold = new Set<number>()
  const code = new Set<number>(ascii)
  const proseRegular = new Set<number>()
  const proseMedium = new Set<number>()
  const notesRegular = new Set<number>()
  const notesMedium = new Set<number>()

  addText(uiCoreRegular, dynamicUiRegular)
  addText(uiCoreMedium, dynamicUiMedium)

  function recordUiText(text: string, weight: CollectState["uiWeight"], extra: boolean) {
    if (weight === "bold") addText(extra ? uiExtraBold : uiCoreBold, text)
    else if (weight === "medium") addText(extra ? uiExtraMedium : uiCoreMedium, text)
    else addText(extra ? uiExtraRegular : uiCoreRegular, text)
  }

  function nextState(node: Element, state: CollectState): CollectState {
    const classes = Array.isArray(node.properties.className) ? node.properties.className.filter((name): name is string => typeof name === "string") : []
    const isCode = node.tagName === "code" || node.tagName === "pre"
    if (isCode) return { ...state, domain: "code" }

    const isUiOverride = node.tagName === "figcaption" || node.properties.dataFootnoteRef !== undefined || hasAnyClass(classes, uiOverrideClasses)
    const entersProse = !isUiOverride && hasAnyClass(classes, proseClasses)
    const domain: CollectState["domain"] = isUiOverride ? "ui" : entersProse ? "prose" : state.domain

    if (domain === "prose") {
      const isStrongTitle = classes.includes("article-title") || classes.includes("note-entry-title")
      const isHeading = proseHeadingTags.has(node.tagName)
      const resetsRegular = node.tagName === "h6"
      const proseStrong = resetsRegular ? false : state.proseStrong || isStrongTitle || isHeading || strongTags.has(node.tagName)
      return { ...state, domain: "prose", proseStrong }
    }

    const inHeaderMenu = state.inHeaderMenu || classes.includes("header-menu")
    const inEntryName = state.inEntryName || classes.includes("entry-name")
    const isBold = node.properties.dataFootnoteRef !== undefined || hasAnyClass(classes, uiBoldClasses) || strongTags.has(node.tagName)
    const isMedium = !inHeaderMenu && hasAnyClass(classes, uiMediumClasses)
    const resetsRegular =
      node.tagName === "figcaption" ||
      classes.includes("weekday") ||
      classes.includes("code-fold-button") ||
      classes.includes("loading-failed") ||
      (inHeaderMenu && classes.includes("header-link"))
    const uiWeight: CollectState["uiWeight"] = isBold ? "bold" : isMedium ? "medium" : resetsRegular ? "regular" : isUiOverride ? "regular" : state.uiWeight
    const uiExtra = state.uiExtra || node.tagName === "figcaption" || hasAnyClass(classes, uiExtraClasses)
    return { ...state, domain: "ui", uiWeight, uiExtra, inHeaderMenu, inEntryName, proseStrong: false }
  }

  function collect(node: RootContent, state: CollectState) {
    if (node.type === "text") {
      if (state.domain === "code") {
        addText(code, node.value)
        return
      }
      if (state.domain === "prose") {
        const target = state.notePage ? (state.proseStrong ? notesMedium : notesRegular) : state.proseStrong ? proseMedium : proseRegular
        addText(target, node.value)
        return
      }
      recordUiText(node.value, state.uiWeight, state.uiExtra)
      // Keep entry-name characters available in both regular and medium UI shards.
      if (state.inEntryName && state.uiWeight === "regular") addText(uiExtraMedium, node.value)
      return
    }
    if (node.type !== "element" || ["script", "style", "head"].includes(node.tagName)) return
    for (const key of ["dataTooltip", "placeholder"]) {
      const value = node.properties[key]
      if (typeof value === "string") addText(uiCoreRegular, value)
    }
    const childState = nextState(node, state)
    for (const child of node.children) collect(child, childState)
    if (node.content) {
      for (const child of node.content.children) collect(child, childState)
    }
  }

  const paths: string[] = []
  for await (const path of glob("**/*.html", { cwd: root })) paths.push(path)
  await mapLimit(paths, maxConcurrency, async (path) => {
    const html = await readFile(join(root, path), "utf8")
    if (!html.includes("fonts/ui.css")) return
    const initial: CollectState = {
      notePage: html.includes("fonts/notes.css"),
      domain: "ui",
      uiWeight: "regular",
      uiExtra: false,
      inHeaderMenu: false,
      inEntryName: false,
      proseStrong: false
    }
    for (const node of fromHtml(html).children) collect(node, initial)
  })
  return { uiCoreRegular, uiCoreMedium, uiCoreBold, uiExtraRegular, uiExtraMedium, uiExtraBold, code, proseRegular, proseMedium, notesRegular, notesMedium }
}

async function writeUiFonts(
  output: string,
  shards: readonly FontShard[],
  sets: {
    uiCoreRegular: Set<number>
    uiCoreMedium: Set<number>
    uiCoreBold: Set<number>
    uiExtraRegular: Set<number>
    uiExtraMedium: Set<number>
    uiExtraBold: Set<number>
  },
  cache: FontCacheContext
) {
  const configs = [
    ["Regular", "400", sets.uiCoreRegular, sets.uiExtraRegular],
    ["Medium", "500", sets.uiCoreMedium, sets.uiExtraMedium],
    ["Bold", "600 700", sets.uiCoreBold, sets.uiExtraBold]
  ] as const

  const tasks: { style: string; weight: string; url: URL; codes: number[] }[] = []
  for (const [style, weight, core, extra] of configs) {
    const url = new URL(import.meta.resolve(`@zf-web-font/opposans/OPPOSans-${style}.woff2`))
    const remaining = [...extra].filter((point) => !core.has(point))
    tasks.push({ style, weight, url, codes: [...core] })
    for (const bucket of partitionByShards(remaining, shards)) {
      tasks.push({ style, weight, url, codes: bucket })
    }
  }

  const uiRules = await mapLimit(tasks, maxConcurrency, async ({ style, weight, url, codes }) => {
    const name = await saveSubset(output, url, codes, cache)
    const unicode = formatUnicodeRange(codes)
    return `@font-face{font-family:"OPPO Sans";src:local("OPPO Sans ${style}"),url(${name}) format("woff2");font-weight:${weight};font-display:swap;unicode-range:${unicode}}`
  })
  await writeFile(join(output, "ui.css"), uiRules.join("\n"))
}

async function writeCodeFont(output: string, code: Set<number>, cache: FontCacheContext) {
  const source = new URL(import.meta.resolve("firacode/distr/woff2/FiraCode-VF.woff2"))
  const codes = [...code]
  const name = await saveSubset(output, source, codes, cache)
  const unicode = formatUnicodeRange(codes)
  const rule = `@font-face{font-family:"Fira Code";src:local("Fira Code"),url(${name}) format("woff2");font-style:normal;font-weight:300 700;font-display:swap;unicode-range:${unicode}}`
  await writeFile(join(output, "code.css"), rule)
}

async function writeProseFonts(
  output: string,
  regularSource: URL,
  regularCss: string,
  regularShards: readonly FontShard[],
  mediumSource: URL,
  mediumShards: readonly FontShard[],
  sets: { proseRegular: Set<number>; proseMedium: Set<number>; notesRegular: Set<number>; notesMedium: Set<number> },
  cache: FontCacheContext
) {
  const license = await readFile(new URL(import.meta.resolve("firacode/LICENSE")), "utf8")
  await writeFile(join(output, "LICENSE.txt"), regularCss.slice(0, regularCss.indexOf("*/") + 2) + "\n" + license)

  interface ProseTask {
    target: "prose" | "notes"
    source: URL
    localName: string
    weight: string
    file: string
    codes: number[]
  }

  const tasks: ProseTask[] = []
  const cuts = [
    { source: regularSource, shards: regularShards, localName: "LXGW WenKai GB", weight: "400", prose: sets.proseRegular, notes: sets.notesRegular },
    { source: mediumSource, shards: mediumShards, localName: "LXGW WenKai GB Medium", weight: "500 700", prose: sets.proseMedium, notes: sets.notesMedium }
  ] as const

  // Keep upstream shard boundaries so editing one article only invalidates affected files.
  for (const cut of cuts) {
    for (const shard of cut.shards) {
      const codes: number[] = []
      const noteCodes: number[] = []
      for (const [first, last] of shard.ranges) {
        for (let point = first; point <= last; point++) {
          if (cut.prose.has(point)) codes.push(point)
          if (cut.notes.has(point)) noteCodes.push(point)
        }
      }
      if (codes.length) tasks.push({ target: "prose", source: cut.source, localName: cut.localName, weight: cut.weight, file: shard.file, codes })
      // Share across months without downloading unrelated article glyphs.
      if (noteCodes.length) tasks.push({ target: "notes", source: cut.source, localName: cut.localName, weight: cut.weight, file: shard.file, codes: noteCodes })
    }
  }

  const rendered = await mapLimit(tasks, maxConcurrency, async ({ target, source, localName, weight, file, codes }) => {
    const name = await saveSubset(output, new URL(file, source), codes, cache)
    const unicode = formatUnicodeRange(codes)
    return {
      target,
      rule: `@font-face{font-family:"LXGW WenKai GB";src:local("${localName}"),url(${name}) format("woff2");font-weight:${weight};font-display:swap;unicode-range:${unicode}}`
    }
  })

  const rules = rendered.filter((item) => item.target === "prose").map((item) => item.rule)
  const noteRules = rendered.filter((item) => item.target === "notes").map((item) => item.rule)
  await Promise.all([writeFile(join(output, "reading.css"), rules.join("\n")), writeFile(join(output, "notes.css"), noteRules.join("\n"))])
}

export async function buildFonts({ dir, cacheDir }: { dir: URL; cacheDir?: string }) {
  sourceBuffers.clear()
  const root = fileURLToPath(dir)
  const regularSource = new URL(import.meta.resolve("lxgw-wenkai-gb-web/lxgwwenkaigb-regular/result.css"))
  const mediumSource = new URL(import.meta.resolve("lxgw-wenkai-gb-web/lxgwwenkaigb-medium/result.css"))
  const [characters, regularCss, mediumCss] = await Promise.all([collectCharacters(root), readFile(regularSource, "utf8"), readFile(mediumSource, "utf8")])
  const regularShards = parseShards(regularCss)
  const mediumShards = parseShards(mediumCss)
  const output = join(root, "fonts")
  const cache: FontCacheContext = { cacheDir, usedFiles: new Set() }
  await mkdir(output, { recursive: true })
  await Promise.all([
    writeUiFonts(output, regularShards, characters, cache),
    writeCodeFont(output, characters.code, cache),
    writeProseFonts(output, regularSource, regularCss, regularShards, mediumSource, mediumShards, characters, cache)
  ])
  await pruneCacheNamespace(cacheDir, "yinyang-fonts", cache.usedFiles)
}
