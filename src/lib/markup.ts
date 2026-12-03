import type { Element } from "hast"
import { fromHtml } from "hast-util-from-html"
import { toHtml } from "hast-util-to-html"
import { visit } from "unist-util-visit"
import type { Entry } from "./content"
import { resolveArticleLinks } from "./markdown/article-links.ts"
import { prepareImageFrames } from "./image-markup.ts"
import { addCodeControls, addMathControls, tableControls } from "./reading-markup.ts"
import { addFootnoteMarkup, markFootnoteClauses } from "./footnote-markup.ts"

export type InlineReadingFeature = "images" | "sidenotes" | "codeFolds"

export function articleScope(entry: Entry) {
  return "entry-" + encodeURIComponent(entry.collection + "/" + entry.id).replaceAll("%", "_")
}

function scrollFade(scroller: Element): Element {
  return { type: "element", tagName: scroller.tagName === "span" ? "span" : "div", properties: { className: ["scroll-fade"] }, children: [scroller] }
}

export function articleMarkup(html: string, canonical: URL, namespace?: string, base = "/", priorityImage = false) {
  const root = fromHtml(html, { fragment: true })
  resolveArticleLinks(root, canonical, namespace, base)
  const features = new Set<InlineReadingFeature>()
  if (prepareImageFrames(root, priorityImage)) features.add("images")

  let hasReadingActions = false
  let codeIndex = 0
  visit(root, "element", (node, index, parent) => {
    if (node.properties.dataSidenote !== undefined) features.add("sidenotes")
    if (node.properties.dataCodeBlock !== undefined) {
      hasReadingActions = true
      const pre = node.children.find((child): child is Element => child.type === "element" && child.tagName === "pre")
      if (pre) {
        if (addCodeControls(node, pre, codeIndex++)) features.add("codeFolds")
        node.children[node.children.indexOf(pre)] = scrollFade(pre)
      }
    }
    // Cached Markdown can still contain the wrapper previously emitted by rehype.
    if (node.properties.dataTable !== undefined && parent && index !== undefined) parent.children[index] = scrollFade(node)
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
      if (parent.type === "element" && parent.properties.dataTable !== undefined) {
        Object.assign(parent.properties, properties)
        parent.children.push(...controls)
      } else {
        parent.children[index] = scrollFade({
          type: "element",
          tagName: "div",
          properties: { className: ["table-scroll"], dataTable: "", ...properties },
          children: [node, ...controls]
        })
      }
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
  return { html: toHtml(root), features, hasReadingActions }
}
