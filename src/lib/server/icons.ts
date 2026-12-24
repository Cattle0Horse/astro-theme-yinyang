import type { IconNode } from "lucide"

function escapeAttr(value: string | number) {
  return String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
}

export function renderLucideInner(icon: IconNode) {
  return icon
    .map(([tag, attrs]) => {
      const pairs = Object.entries(attrs)
        .filter((entry): entry is [string, string | number] => entry[1] !== undefined)
        .map(([key, value]) => `${key}="${escapeAttr(value)}"`)
        .join(" ")
      return pairs ? `<${tag} ${pairs}></${tag}>` : `<${tag}></${tag}>`
    })
    .join("")
}

export function renderLucideSvg(icon: IconNode, extraAttrs: Record<string, string | number | boolean | undefined> = {}) {
  const attrs: Record<string, string | number | boolean | undefined> = {
    xmlns: "http://www.w3.org/2000/svg",
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 2,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    ...extraAttrs
  }
  const serialized = Object.entries(attrs)
    .filter((entry): entry is [string, string | number | true] => entry[1] !== undefined && entry[1] !== false)
    .map(([key, value]) => (value === true ? key : `${key}="${escapeAttr(value)}"`))
    .join(" ")
  return `<svg ${serialized}>${renderLucideInner(icon)}</svg>`
}
