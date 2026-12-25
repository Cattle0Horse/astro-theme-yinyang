import parseSrcset from "@prettier/parse-srcset"
import type { Definition, Html, Image, Link } from "mdast"
import { directiveFromMarkdown } from "mdast-util-directive"
import { fromMarkdown } from "mdast-util-from-markdown"
import { directive } from "micromark-extension-directive"
import { visit } from "unist-util-visit"
import { isRelativeResource } from "./resources.ts"

export interface EntryMarkdownOptions {
  canonical: string
  author?: string
  frontmatter?: boolean
  indexNotice?: boolean | string
  llmsUrl?: string
  assetPrefix?: string
  attachments?: Iterable<string>
}

interface TextEdit {
  start: number
  end: number
  replacement: string
}

const HTML_RESOURCE_ATTRIBUTES = new Set(["href", "src", "poster", "xlink:href"])

function yamlString(value: string) {
  return (
    "'" +
    value
      .replace(/[\r\n]+/gu, " ")
      .trim()
      .replaceAll("'", "''") +
    "'"
  )
}

function siteIndexNotice(llmsUrl: string, eol: string) {
  return ["> ## Site Index", `> Fetch the complete site index at: ${llmsUrl}`, "> Use this file to discover all available pages before exploring further."].join(eol)
}

function resolveNotice(indexNotice: boolean | string | undefined, llmsUrl: string | undefined, eol: string) {
  if (!indexNotice) return ""
  if (typeof indexNotice === "string") {
    const trimmed = indexNotice.trim()
    if (!trimmed) return ""
    const resolved = llmsUrl ? trimmed.replaceAll("{llmsUrl}", llmsUrl) : trimmed
    return resolved.replace(/\r?\n/gu, eol)
  }
  return llmsUrl ? siteIndexNotice(llmsUrl, eol) : ""
}

function normalizeAttachmentPath(value: string): string | undefined {
  if (!isRelativeResource(value)) return
  let path: string
  try {
    path = decodeURIComponent(value.split(/[?#]/u, 1)[0]).replaceAll("\\", "/")
  } catch {
    return
  }
  const segments = path.split("/").filter((segment) => segment !== ".")
  if (!path || path.startsWith("/") || segments.some((part) => !part || part === ".." || part.startsWith(".") || part.includes("\0"))) return
  return segments.join("/")
}

function rewriteAttachmentHref(value: string, attachments: ReadonlySet<string>, assetPrefix: string) {
  const normalized = normalizeAttachmentPath(value)
  if (!normalized || !attachments.has(normalized)) return value
  return assetPrefix + value.replace(/^(?:\.\/)+/u, "")
}

function rewriteFrontmatterCover(yaml: string, attachments: ReadonlySet<string>, assetPrefix: string) {
  return yaml.replace(/^(cover[ \t]*:[ \t]*)(.+)$/mu, (full, key: string, rest: string) => {
    const single = /^'((?:''|[^'])*)'([ \t]*(?:#.*)?)$/u.exec(rest)
    if (single) {
      const value = single[1]!.replaceAll("''", "'")
      const rewritten = rewriteAttachmentHref(value, attachments, assetPrefix)
      return rewritten === value ? full : `${key}'${rewritten.replaceAll("'", "''")}'${single[2]}`
    }
    const double = /^"((?:\\.|[^"\\])*)"([ \t]*(?:#.*)?)$/u.exec(rest)
    if (double) {
      const value = double[1]!
      const rewritten = rewriteAttachmentHref(value, attachments, assetPrefix)
      return rewritten === value ? full : `${key}"${rewritten}"${double[2]}`
    }
    const plain = /^([^\s#][^#]*?)([ \t]*(?:#.*)?)$/u.exec(rest)
    if (!plain) return full
    const value = plain[1]!.trimEnd()
    const rewritten = rewriteAttachmentHref(value, attachments, assetPrefix)
    if (rewritten === value) return full
    return `${key}${rewritten}${plain[1]!.slice(value.length)}${plain[2]}`
  })
}

function scanDestination(source: string, index: number, limit: number, allowCloseParen: boolean): { start: number; end: number } | undefined {
  let i = index
  while (i < limit && /\s/u.test(source[i]!)) i++
  if (i >= limit) return
  if (source[i] === "<") {
    const start = i + 1
    for (let j = start; j < limit; j++) {
      const ch = source[j]!
      if (ch === "\\") {
        j++
        continue
      }
      if (ch === ">") return { start, end: j }
      if (ch === "\n" || ch === "\r") return
    }
    return
  }
  const start = i
  let depth = 0
  let j = start
  while (j < limit) {
    const ch = source[j]!
    if (ch === "\\" && j + 1 < limit) {
      j += 2
      continue
    }
    if (/\s/u.test(ch)) break
    if (allowCloseParen) {
      if (ch === "(") depth++
      else if (ch === ")") {
        if (depth === 0) break
        depth--
      }
    }
    j++
  }
  return j > start ? { start, end: j } : undefined
}

function imageDestinationSpan(body: string, start: number, end: number) {
  let depth = 0
  let i = start + 2
  while (i < end) {
    const ch = body[i]!
    if (ch === "\\") {
      i += 2
      continue
    }
    if (ch === "[") depth++
    else if (ch === "]") {
      if (depth === 0) break
      depth--
    }
    i++
  }
  if (body[i] !== "]" || body[i + 1] !== "(") return
  return scanDestination(body, i + 2, end, true)
}

function linkDestinationSpan(body: string, node: Link, start: number, end: number) {
  const afterChildren = node.children.at(-1)?.position?.end.offset ?? start + 1
  const close = body.indexOf("](", afterChildren)
  if (close === -1 || close >= end) return
  return scanDestination(body, close + 2, end, true)
}

function definitionDestinationSpan(body: string, start: number, end: number) {
  let i = start + 1
  while (i < end) {
    const ch = body[i]!
    if (ch === "\\") {
      i += 2
      continue
    }
    if (ch === "]") break
    i++
  }
  if (body[i] !== "]" || body[i + 1] !== ":") return
  return scanDestination(body, i + 2, end, false)
}

function rewriteSrcset(value: string, attachments: ReadonlySet<string>, assetPrefix: string) {
  try {
    const candidates = parseSrcset(value)
    let changed = false
    const formatted = candidates.map((candidate) => {
      const rewritten = rewriteAttachmentHref(candidate.source.value, attachments, assetPrefix)
      if (rewritten !== candidate.source.value) changed = true
      const descriptor = candidate.width ? `${candidate.width.value}w` : candidate.density ? `${candidate.density.value}x` : ""
      return descriptor ? `${rewritten} ${descriptor}` : rewritten
    })
    return changed ? formatted.join(", ") : value
  } catch {
    return value
  }
}

function collectHtmlEdits(html: string, baseOffset: number, attachments: ReadonlySet<string>, assetPrefix: string, edits: TextEdit[]) {
  let i = 0
  while (i < html.length) {
    const open = html.indexOf("<", i)
    if (open === -1) break
    if (html.startsWith("<!--", open)) {
      const close = html.indexOf("-->", open + 4)
      i = close === -1 ? html.length : close + 3
      continue
    }
    const next = html[open + 1]
    if (!next || !/[A-Za-z]/u.test(next)) {
      i = open + 1
      continue
    }
    let cursor = open + 2
    while (cursor < html.length && /[A-Za-z0-9:_-]/u.test(html[cursor]!)) cursor++
    while (cursor < html.length) {
      while (cursor < html.length && /\s/u.test(html[cursor]!)) cursor++
      if (cursor >= html.length || html[cursor] === ">") {
        cursor++
        break
      }
      if (html[cursor] === "/" && html[cursor + 1] === ">") {
        cursor += 2
        break
      }
      const nameStart = cursor
      while (cursor < html.length && !/[\s=/>]/u.test(html[cursor]!)) cursor++
      const name = html.slice(nameStart, cursor).toLowerCase()
      while (cursor < html.length && /\s/u.test(html[cursor]!)) cursor++
      if (html[cursor] !== "=") continue
      cursor++
      while (cursor < html.length && /\s/u.test(html[cursor]!)) cursor++
      if (cursor >= html.length) break
      const quote = html[cursor]
      let valueStart: number
      let valueEnd: number
      if (quote === '"' || quote === "'") {
        valueStart = cursor + 1
        const closeQuote = html.indexOf(quote, valueStart)
        if (closeQuote === -1) break
        valueEnd = closeQuote
        cursor = closeQuote + 1
      } else {
        valueStart = cursor
        while (cursor < html.length && !/[\s>]/u.test(html[cursor]!)) cursor++
        valueEnd = cursor
      }
      const rawValue = html.slice(valueStart, valueEnd)
      if (HTML_RESOURCE_ATTRIBUTES.has(name)) {
        const rewritten = rewriteAttachmentHref(rawValue, attachments, assetPrefix)
        if (rewritten !== rawValue) edits.push({ start: baseOffset + valueStart, end: baseOffset + valueEnd, replacement: rewritten })
      } else if (name === "srcset") {
        const rewritten = rewriteSrcset(rawValue, attachments, assetPrefix)
        if (rewritten !== rawValue) edits.push({ start: baseOffset + valueStart, end: baseOffset + valueEnd, replacement: rewritten })
      }
    }
    i = cursor
  }
}

function rewriteBodyAttachments(body: string, attachments: ReadonlySet<string>, assetPrefix: string) {
  const tree = fromMarkdown(body, {
    extensions: [directive()],
    mdastExtensions: [directiveFromMarkdown()]
  })
  const edits: TextEdit[] = []
  visit(tree, (node) => {
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if (start === undefined || end === undefined) return
    if (node.type === "image" || node.type === "link" || node.type === "definition") {
      const target = node as Image | Link | Definition
      const normalized = normalizeAttachmentPath(target.url)
      if (!normalized || !attachments.has(normalized)) return
      const span =
        node.type === "image" ? imageDestinationSpan(body, start, end) : node.type === "link" ? linkDestinationSpan(body, node, start, end) : definitionDestinationSpan(body, start, end)
      if (!span) return
      const rawDestination = body.slice(span.start, span.end)
      const rewritten = rewriteAttachmentHref(rawDestination, attachments, assetPrefix)
      if (rewritten !== rawDestination) edits.push({ start: span.start, end: span.end, replacement: rewritten })
      return
    }
    if (node.type === "html") {
      collectHtmlEdits((node as Html).value, start, attachments, assetPrefix, edits)
    }
  })
  if (!edits.length) return body
  edits.sort((a, b) => b.start - a.start)
  let result = body
  for (const edit of edits) {
    result = result.slice(0, edit.start) + edit.replacement + result.slice(edit.end)
  }
  return result
}

export function formatEntryMarkdown(raw: string, { canonical, author, frontmatter = true, indexNotice = true, llmsUrl, assetPrefix, attachments }: EntryMarkdownOptions) {
  const eol = raw.includes("\r\n") ? "\r\n" : "\n"
  const notice = resolveNotice(indexNotice, llmsUrl, eol)
  const attachmentSet = new Set<string>()
  if (assetPrefix && attachments) {
    for (const item of attachments) {
      const normalized = normalizeAttachmentPath(item)
      if (normalized) attachmentSet.add(normalized)
    }
  }
  const rewriteAssets = Boolean(assetPrefix && attachmentSet.size)
  if (!frontmatter && !notice && !rewriteAssets) return raw

  const match = /^(?:\uFEFF)?---[ \t]*\r?\n([\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/u.exec(raw)
  if (!match) {
    const rewrittenBody = rewriteAssets ? rewriteBodyAttachments(raw, attachmentSet, assetPrefix!) : raw
    if (!notice) return rewrittenBody
    const trimmed = rewrittenBody.replace(/^(?:\r?\n)+/u, "")
    return trimmed ? `${notice}${eol}${eol}${trimmed}` : `${notice}${eol}`
  }

  let existing = (match[1] ?? "").replace(/\r?\n$/u, "")
  if (rewriteAssets && existing) existing = rewriteFrontmatterCover(existing, attachmentSet, assetPrefix!)
  const extra: string[] = []
  if (frontmatter) {
    if (author?.trim() && !/^authors?\s*:/mu.test(existing)) extra.push(`author: ${yamlString(author)}`)
    if (!/^canonical\s*:/mu.test(existing)) extra.push(`canonical: ${yamlString(canonical)}`)
  }
  const merged = [existing, ...extra].filter(Boolean).join(eol)
  const bom = raw.startsWith("\uFEFF") ? "\uFEFF" : ""
  const header = merged ? `${bom}---${eol}${merged}${eol}---` : `${bom}---${eol}---`

  const rest = raw.slice(match[0].length)
  const rewrittenRest = rewriteAssets ? rewriteBodyAttachments(rest, attachmentSet, assetPrefix!) : rest
  if (!notice) return `${header}${eol}${rewrittenRest}`
  const body = rewrittenRest.replace(/^(?:\r?\n)+/u, "")
  return body ? `${header}${eol}${eol}${notice}${eol}${eol}${body}` : `${header}${eol}${eol}${notice}${eol}`
}
