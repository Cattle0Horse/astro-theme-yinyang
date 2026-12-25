import type { Element, Root } from "hast"
import { rehypeHeadingIds } from "@astrojs/markdown-remark"
import { fromHtml } from "hast-util-from-html"
import type { Plugin } from "unified"
import { visit } from "unist-util-visit"
import { resolveSidenoteHeadingConflicts } from "../../../core/markdown/article-links"
import { imageCandidates, isRelativeResource, resourceAttributes } from "../../../core/markdown/resources"

export const rehypeReading: Plugin<[], Root> = function () {
  const assignHeadingIds = rehypeHeadingIds()
  return (tree, file) => {
    let hasSidenotes = false
    const assets = new Set<string>()
    const collect = ({ properties }: Element) => {
      const candidates = typeof properties.srcSet === "string" ? imageCandidates(properties.srcSet).map(({ source }) => source.value) : []
      for (const value of [...resourceAttributes.map((key) => properties[key]), ...candidates]) {
        if (isRelativeResource(value)) assets.add(value)
      }
    }
    visit(tree, (node: Element | { type: string; value?: unknown }) => {
      if ("properties" in node) {
        hasSidenotes ||= node.properties.dataSidenote !== undefined
        collect(node)
        const { src } = node.properties
        if (node.tagName === "img" && isRelativeResource(src)) node.properties["data-original"] = src
      }
      if (node.type === "raw" && "value" in node && typeof node.value === "string") {
        visit(fromHtml(node.value, { fragment: true }), "element", collect)
      }
    })
    if (file.data.astro?.frontmatter) {
      file.data.astro.frontmatter.assetReferences = [...assets]
    }
    if (hasSidenotes) {
      // Reserve Astro's heading IDs before disambiguating sidenotes and collecting the final heading list.
      assignHeadingIds?.(tree, file, () => {})
      resolveSidenoteHeadingConflicts(tree)
    }
    visit(tree, "element", (node, index, parent) => {
      if (!parent || index === undefined) return
      if (node.tagName !== "pre") return
      const code = node.children[0]
      if (code?.type === "element" && code.tagName === "code" && code.children.every((child) => child.type === "text")) {
        const source = code.children
          .map((child) => child.value)
          .join("")
          .replace(/\n$/u, "")
        code.children = source
          .split("\n")
          .flatMap((line, index) => [
            ...(index > 0 ? [{ type: "text" as const, value: "\n" }] : []),
            { type: "element" as const, tagName: "span", properties: { className: ["line"] }, children: [{ type: "text" as const, value: line }] }
          ])
      }
      const wrapper: Element = { type: "element", tagName: "div", properties: { dataCodeBlock: "" }, children: [node] }
      parent.children[index] = wrapper
      return ["skip", index + 1]
    })
  }
}
