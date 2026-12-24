import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { Check, ChevronDown, CircleAlert, Copy, ListOrdered, LoaderCircle, WrapText } from "lucide-react"

export const readingIconIds = {
  copy: "yi-copy",
  loaderCircle: "yi-loader-circle",
  check: "yi-check",
  circleAlert: "yi-circle-alert",
  listOrdered: "yi-list-ordered",
  wrapText: "yi-wrap-text",
  chevronDown: "yi-chevron-down"
} as const

const spriteIcons = [
  [readingIconIds.copy, Copy],
  [readingIconIds.loaderCircle, LoaderCircle],
  [readingIconIds.check, Check],
  [readingIconIds.circleAlert, CircleAlert],
  [readingIconIds.listOrdered, ListOrdered],
  [readingIconIds.wrapText, WrapText],
  [readingIconIds.chevronDown, ChevronDown]
] as const

let cachedSymbols: string | undefined

export function readingSpriteSymbols() {
  if (cachedSymbols !== undefined) return cachedSymbols
  cachedSymbols = spriteIcons
    .map(([id, Icon]) => {
      const markup = renderToStaticMarkup(createElement(Icon))
      const inner = markup.replace(/^<svg[^>]*>/u, "").replace(/<\/svg>$/u, "")
      return `<symbol id="${id}" viewBox="0 0 24 24">${inner}</symbol>`
    })
    .join("")
  return cachedSymbols
}
