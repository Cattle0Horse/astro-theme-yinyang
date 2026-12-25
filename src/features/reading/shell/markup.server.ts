import type { Element } from "hast"
import { fromHtml } from "hast-util-from-html"
import { toHtml } from "hast-util-to-html"
import { EXIT, visit } from "unist-util-visit"
import type { Entry } from "../../../core/publishing/content"
import { resolveArticleLinks } from "../../../core/markdown/article-links.ts"
import { prepareImageFrames } from "../images/markup.server.ts"
import { addCodeControls, addMathControls, tableControls } from "../code/markup.server.ts"
import { addFootnoteMarkup, markFootnoteClauses } from "../annotations/footnote-markup.server.ts"

import type { InlineReadingFeature } from "../../../core/publishing/entry-render.ts"

export type { InlineReadingFeature }

export function articleScope(entry: Entry) {
  return "entry-" + encodeURIComponent(entry.collection + "/" + entry.id).replaceAll("%", "_")
}

function scrollFade(scroller: Element): Element {
  return { type: "element", tagName: scroller.tagName === "span" ? "span" : "div", properties: { className: ["scroll-fade"] }, children: [scroller] }
}

function unwrapCachedTables(root: ReturnType<typeof fromHtml>) {
  // Older rehype output wrapped the table before adding reading controls.
  visit(root, "element", (node, index, parent) => {
    if (node.properties.dataTable === undefined || !parent || index === undefined || node.children.length !== 1) return
    const [table] = node.children
    if (table.type !== "element" || table.tagName !== "table") return
    parent.children[index] = table
    return ["skip", index]
  })
}

const mediaTags = new Set(["img", "video", "audio", "iframe", "svg", "table", "figure", "canvas", "hr"])

// Classify the finished markup once. Only actual line wrapping depends on the viewport.
function noteContent(root: ReturnType<typeof fromHtml>) {
  let paragraph: Element | undefined
  let media = false
  let text = false
  visit(root, (node) => {
    if (node.type === "text" && node.value.trim()) text = true
    if (node.type !== "element") return
    if (!paragraph && node.tagName === "p") paragraph = node
    const classes = node.properties.className
    if (mediaTags.has(node.tagName) || (Array.isArray(classes) && classes.includes("katex-display"))) media = true
    if (media && paragraph) return EXIT
  })
  if (!media && !text) return
  if (!media && paragraph && root.children.every((node) => node.type !== "element" || node === paragraph)) return { single: true }
  let excerpt = ""
  if (paragraph)
    visit(paragraph, "text", (node) => {
      excerpt += node.value
    })
  return { single: false, excerpt: excerpt.trim() }
}

export function articleMarkup(html: string, canonical: URL, namespace?: string, base = "/", priorityImage = false, originals?: ReadonlyMap<string, { path: string }>) {
  const root = fromHtml(html, { fragment: true })
  unwrapCachedTables(root)
  resolveArticleLinks(root, canonical, namespace, base)
  const features = new Set<InlineReadingFeature>()
  const headings = new Set<string>()
  visit(root, "element", ({ tagName, properties }) => {
    if (properties.dataSidenote !== undefined) {
      features.add("sidenotes")
      return "skip"
    }
    if (properties.dataFootnotes !== undefined) return "skip"
    if (/^h[2-4]$/u.test(tagName) && typeof properties.id === "string" && properties.ariaHidden !== "true") {
      headings.add(properties.id)
    }
  })

  if (prepareImageFrames(root, canonical, priorityImage, originals)) features.add("images")
  let hasKatex = false
  let hasReadingActions = false
  let codeIndex = 0
  visit(root, "element", (node, index, parent) => {
    const classes = node.properties.className
    if (Array.isArray(classes) && classes.includes("katex")) hasKatex = true
    if (node.properties.dataCodeBlock !== undefined) {
      hasReadingActions = true
      const pre = node.children.find((child): child is Element => child.type === "element" && child.tagName === "pre")
      if (pre) {
        if (addCodeControls(node, pre, codeIndex++)) features.add("codeFolds")
        node.children[node.children.indexOf(pre)] = scrollFade(pre)
      }
    }
    if (node.tagName === "th") {
      node.children = [{ type: "element", tagName: "span", properties: { className: ["table-heading"] }, children: node.children }]
    }
    if (node.tagName === "table" && parent && index !== undefined) {
      const controls = tableControls(node)
      const caption = node.children.find((child) => child.type === "element" && child.tagName === "caption")
      let label = ""
      if (caption) {
        visit(caption, "text", ({ value }) => {
          label += value
        })
      }
      const properties = { tabIndex: 0, role: "region", ariaLabel: label.trim() || "可横向滚动的表格" }
      hasReadingActions ||= controls.length > 0
      const frame = scrollFade({
        type: "element",
        tagName: "div",
        properties: { className: ["table-scroll"], dataTable: "", ...properties },
        children: [node]
      })
      frame.properties.className = ["scroll-fade", "table-frame"]
      frame.children.push(...controls)
      parent.children[index] = frame
    }
    if (node.tagName === "span" && Array.isArray(node.properties.className) && node.properties.className.includes("katex-display")) {
      hasReadingActions = addMathControls(node) || hasReadingActions
      if (parent && index !== undefined) parent.children[index] = scrollFade(node)
    }
    addFootnoteMarkup(node)
    const { id } = node.properties
    if (!/^h[1-6]$/u.test(node.tagName) || typeof id !== "string" || id.endsWith("footnote-label") || node.properties.ariaHidden === "true") return
    node.children.push({
      type: "element",
      tagName: "a",
      properties: { className: ["heading-permalink"], href: "#" + encodeURIComponent(id), ariaLabel: "章节链接", dataAstroReload: "" },
      children: []
    })
  })
  markFootnoteClauses(root)
  return { html: toHtml(root), features, headings, hasKatex, hasReadingActions, note: namespace ? noteContent(root) : undefined }
}
