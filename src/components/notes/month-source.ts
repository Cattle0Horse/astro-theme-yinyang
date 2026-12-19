import { prepareReading } from "../../lib/entry-transition"
import { hasReadingFeature } from "../../lib/reading-features"

const enhancements = [
  ["[data-has-sidenotes]", () => import("../../lib/reading-sidenotes.client")],
  ["[data-has-code-folds]", () => import("../../lib/reading-code.client")],
  ["[data-has-images]", () => import("../../lib/reading-images.client")]
] as const

// Only adopt the month's markup, never rerun scripts or copy the fetched page shell.
export async function fetchMonth(path: string, month: string, signal: AbortSignal) {
  const response = await fetch(path, { signal })
  if (!response.ok) throw new Error("无法读取月份页")
  const template = document.createElement("template")
  const html = await response.text()
  signal.throwIfAborted()
  template.innerHTML = html
  const source = template.content.querySelector<HTMLElement>(".note-window > .note-month")
  if (!source || source.dataset.month !== month) throw new Error("月份页内容不匹配")
  const style = template.content.querySelector<HTMLLinkElement>("link[data-katex-style]")
  if (style && !document.head.querySelector("link[data-katex-style]")) document.head.append(style)
  source.remove()
  const modules = enhancements.filter(([selector]) => source.querySelector(selector) && !hasReadingFeature(selector))
  void Promise.allSettled([prepareReading(source), ...modules.map(([, load]) => load())])
  return source
}
