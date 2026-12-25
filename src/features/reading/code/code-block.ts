import { installReadingFeature } from "../../../core/runtime/feature-registry"
import { patchHistoryState, readHistoryState } from "../../../core/runtime/protocol"

export function animateCodeHeight(pre: HTMLElement, update: () => void, duration: number) {
  const height = pre.getBoundingClientRect().height
  const fold = pre.closest("[data-code-block]")?.querySelector<HTMLElement>(":scope > [data-code-fold]")
  const foldMargin = fold ? getComputedStyle(fold).marginBlockStart : undefined
  for (const element of [pre, fold]) {
    for (const animation of element?.getAnimations() ?? []) {
      if (animation.id === "code-motion") animation.cancel()
    }
  }
  update()
  const nextHeight = pre.getBoundingClientRect().height
  const nextFoldMargin = fold ? getComputedStyle(fold).marginBlockStart : undefined
  if (height === nextHeight) return
  const heights = [height + "px", nextHeight + "px"]
  const timing = { duration, easing: "cubic-bezier(.42,0,.58,1)" }
  const animation = pre.animate({ height: heights, maxHeight: heights }, timing)
  animation.id = "code-motion"
  if (fold && foldMargin && nextFoldMargin && foldMargin !== nextFoldMargin) {
    fold.animate({ marginBlockStart: [foldMargin, nextFoldMargin] }, timing).id = "code-motion"
  }
  pre.setAttribute("data-code-motion", "")
  const clean = () => {
    if (!pre.getAnimations().some((other) => other.id === "code-motion" && other.playState === "running")) pre.removeAttribute("data-code-motion")
  }
  void animation.finished.then(clean, clean)
}

export function mountCodeFolds(article: HTMLElement) {
  const controller = new AbortController()

  function apply(pre: Element, collapsed: boolean) {
    const button = pre.closest("[data-code-block]")?.querySelector<HTMLButtonElement>(":scope > [data-code-fold] > button")
    if (!button) return
    pre.toggleAttribute("data-collapsed", collapsed)
    button.setAttribute("aria-expanded", String(!collapsed))
    const label = button.querySelector("span")
    if (label) label.textContent = collapsed ? "展开全部 (" + button.dataset.codeLines + " 行)" : "收起代码"
  }

  const saved = readHistoryState().yinyangExpandedCode?.[article.id]
  if (Array.isArray(saved)) {
    article.querySelectorAll("[data-code-index]").forEach((pre) => {
      if (saved.includes(Number(pre.getAttribute("data-code-index")))) apply(pre, false)
    })
  }

  function save(pre: HTMLElement, collapsed: boolean) {
    const index = Number(pre.getAttribute("data-code-index"))
    const open = readHistoryState().yinyangExpandedCode
    const indexes: number[] = Array.isArray(open?.[article.id]) ? open[article.id] : []
    const next = indexes.filter((value) => value !== index)
    if (!collapsed) next.push(index)
    patchHistoryState({ yinyangExpandedCode: { ...open, [article.id]: next } })
  }

  article.addEventListener(
    "scroll",
    (event) => {
      const pre = event.target
      if (!(pre instanceof HTMLElement) || !pre.matches("pre[data-code-index][data-collapsed]") || pre.scrollTop <= 0) return
      // Find in page can scroll the clipped code vertically to reach a match.
      const offset = pre.scrollTop
      apply(pre, false)
      save(pre, false)
      window.scrollBy({ top: offset, behavior: "instant" })
    },
    { capture: true, passive: true, signal: controller.signal }
  )

  article.addEventListener(
    "click",
    (event) => {
      const button = event.target instanceof Element ? event.target.closest("[data-code-fold] > button") : null
      const pre = button?.closest("[data-code-block]")?.querySelector<HTMLPreElement>(":scope > .scroll-fade > pre")
      if (!pre) return
      const collapsed = !pre.hasAttribute("data-collapsed")
      save(pre, collapsed)
      animateCodeHeight(pre, () => apply(pre, collapsed), 360)
    },
    { signal: controller.signal }
  )
  return () => controller.abort()
}

export function installCodeFolds() {
  installReadingFeature("[data-has-code-folds]", mountCodeFolds)
}
