import { Check, ChevronDown, CircleAlert, Copy, ListOrdered, LoaderCircle, WrapText } from "lucide"
import { renderLucideInner } from "../../../core/publishing/icons.ts"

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
  cachedSymbols = spriteIcons.map(([id, icon]) => `<symbol id="${id}" viewBox="0 0 24 24">${renderLucideInner(icon)}</symbol>`).join("")
  return cachedSymbols
}
