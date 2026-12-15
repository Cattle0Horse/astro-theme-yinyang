import type { Root } from "hast"
import { visit } from "unist-util-visit"
import { imageCandidates, resolveResourceUrl, resourceAttributes } from "./resources.ts"

const idReferences = ["ariaDescribedBy", "ariaLabelledBy", "ariaControls", "ariaDetails", "ariaOwns", "ariaActiveDescendant", "ariaErrorMessage", "htmlFor", "headers", "list", "form"]
const paintReferences = ["clipPath", "fill", "filter", "marker", "markerStart", "markerMid", "markerEnd", "mask", "stroke", "style"]

export function resolveSidenoteHeadingConflicts(root: Root) {
  const counts = new Map<string, number>()
  visit(root, "element", ({ properties: { id } }) => {
    if (typeof id === "string") counts.set(id, (counts.get(id) ?? 0) + 1)
  })
  visit(root, "element", (note) => {
    if (typeof note.properties.dataSidenote !== "string") return
    const prefix = "sidenote-" + note.properties.dataSidenote + "-"
    const renamed = new Map<string, string>()
    visit(note, "element", ({ tagName, properties }) => {
      const { id } = properties
      if (!/^h[1-6]$/u.test(tagName) || typeof id !== "string" || !id.startsWith(prefix)) return
      const count = counts.get(id) ?? 0
      if (count < 2) return
      let suffix = 1
      while (counts.has(id + "-" + suffix)) suffix++
      const unique = id + "-" + suffix
      counts.set(id, count - 1)
      counts.set(unique, 1)
      properties.id = unique
      renamed.set(id, unique)
    })
    if (!renamed.size) return
    visit(note, "element", ({ properties }) => {
      const { href } = properties
      if (typeof href !== "string" || !href.startsWith("#")) return
      const target = renamed.get(decodeFragment(href.slice(1)))
      if (target) properties.href = "#" + encodeURIComponent(target)
    })
  })
}

export function resolveArticleLinks(root: Root, canonical: URL, namespace: string | undefined, base: string) {
  const ids = new Set<string>()
  const scoped = (id: string) => (namespace && ids.has(id) ? namespace + "-" + id : id)
  if (namespace) {
    visit(root, "element", ({ tagName, properties }) => {
      if (typeof properties.id === "string") ids.add(properties.id)
      if (tagName === "a" && typeof properties.name === "string") ids.add(properties.name)
    })
  }
  const resolve = (value: string, fragment = false) => {
    if (value.startsWith("#")) {
      if (!namespace || !fragment) return value
      return ids.has(decodeFragment(value.slice(1))) ? "#" + namespace + "-" + value.slice(1) : canonical.pathname + value
    }
    if (/^(?:\/\/|[a-z][a-z+\d.-]*:)/iu.test(value)) return value
    const url = resolveResourceUrl(value, canonical, base)
    if (fragment && namespace && url.pathname === canonical.pathname && !url.search && url.hash && ids.has(decodeFragment(url.hash.slice(1)))) {
      return "#" + namespace + "-" + url.hash.slice(1)
    }
    return url.pathname + url.search + url.hash
  }
  visit(root, "element", ({ tagName, properties }) => {
    if (typeof properties.id === "string") properties.id = scoped(properties.id)
    if (tagName === "a" && typeof properties.name === "string") properties.name = scoped(properties.name)
    if (namespace) {
      for (const key of idReferences) {
        const values = properties[key]
        if (Array.isArray(values)) properties[key] = values.map((value) => (typeof value === "string" ? scoped(value) : value))
        else if (typeof values === "string") properties[key] = values.split(/\s+/u).map(scoped).join(" ")
      }
      for (const key of paintReferences) {
        const value = properties[key]
        if (typeof value !== "string") continue
        properties[key] = value.replace(/\burl\(\s*(["']?)#([^"'()\s]+)\1\s*\)/giu, (reference, quote: string, fragment: string) => {
          const id = decodeFragment(fragment)
          const target = scoped(id)
          return target === id ? reference : "url(" + quote + "#" + encodeURIComponent(target) + quote + ")"
        })
      }
    }
    for (const key of resourceAttributes) {
      const value = properties[key]
      if (typeof value === "string" && value) properties[key] = resolve(value, key === "href" || key === "xLinkHref")
    }
    if (typeof properties.srcSet === "string") {
      let result = properties.srcSet
      for (const { source } of imageCandidates(result).reverse()) {
        result = result.slice(0, source.startOffset) + resolve(source.value) + result.slice(source.startOffset + source.value.length)
      }
      properties.srcSet = result
    }
  })
}

function decodeFragment(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
