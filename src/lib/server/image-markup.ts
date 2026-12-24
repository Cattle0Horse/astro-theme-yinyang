import type { Element, Root } from "hast"
import { visitParents } from "unist-util-visit-parents"

export function prepareImageFrames(root: Root, canonical: URL, priorityImage: boolean, originals?: ReadonlyMap<string, { path: string }>) {
  let hasImages = false
  visitParents(root, { type: "element", tagName: "img" }, (node, ancestors) => {
    const { src, alt } = node.properties
    // Astro's image rendering also emits this attribute as `dataoriginal`.
    const dataOriginal = node.properties.dataOriginal ?? node.properties.dataoriginal
    delete node.properties.dataOriginal
    delete node.properties.dataoriginal
    const parent = ancestors.at(-1)
    if (!parent || (parent.type === "element" && parent.tagName === "picture")) return
    if (typeof src !== "string" || /\.svg(?:[?#]|$)/iu.test(src) || src.startsWith("data:image/svg")) return
    if (priorityImage && !hasImages) {
      node.properties.loading = "eager"
      node.properties.fetchPriority = "high"
    }
    const width = Number(node.properties.width)
    const height = Number(node.properties.height)
    if (typeof node.properties.sizes === "string" && node.properties.dataAstroImage === "constrained") {
      const maxWidth = Math.min(width, 800)
      if (maxWidth > 0) {
        const fallback = "(max-width: " + maxWidth + "px) 100vw, " + maxWidth + "px"
        node.properties.sizes = node.properties.loading === "lazy" ? "auto, " + fallback : fallback
      }
    }
    const sized = width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height)
    const frame: Element = {
      type: "element",
      tagName: "span",
      properties: {
        className: sized ? ["loading-image-frame", "is-loading"] : ["loading-image-frame", "is-loading", "size-unknown"],
        ...(sized && { style: "--image-width:" + width + "px;--image-ratio:" + width + "/" + height })
      },
      children: [node]
    }
    hasImages = true
    const container = ancestors.at(-2)
    if (container && parent.type === "element" && parent.tagName === "a" && parent.children.length === 1) {
      // Keep the retry button outside an author-supplied link.
      if (typeof alt === "string" && alt.trim() && parent.properties.ariaLabel == null && parent.properties.ariaLabelledBy == null) {
        parent.properties.ariaLabel = alt
      }
      frame.children = [parent]
      container.children[container.children.indexOf(parent)] = frame
      return "skip"
    }
    let href = src
    const original = typeof dataOriginal === "string" ? originals?.get(dataOriginal) : undefined
    if (original && typeof dataOriginal === "string") {
      const suffix = dataOriginal.match(/[?#].*$/u)?.[0] ?? ""
      const path = original.path.split("/").map(encodeURIComponent).join("/")
      const url = new URL(path + suffix, canonical)
      href = url.pathname + url.search + url.hash
    }
    if (/^(?:\/|https?:\/\/)/iu.test(href) && !ancestors.some((ancestor) => ancestor.type === "element" && ["a", "button"].includes(ancestor.tagName))) {
      const label = typeof alt === "string" && alt.trim() ? "查看原图（" + alt.trim() + "）" : "查看原图"
      frame.children = [{ type: "element", tagName: "a", properties: { href, ariaLabel: label, dataImageZoom: "", dataAstroReload: "" }, children: [node] }]
    }
    parent.children[parent.children.indexOf(node)] = frame
    return "skip"
  })
  return hasImages
}
