import { prepareCopyIcon } from "./copy-state"
import { hasReadingFeature } from "./reading-features"

const loadSidenotes = () => import("./reading-sidenotes.client")

// Start the known detail-page controls while Astro is still fetching the page.
export function preloadReadingActions() {
  return Promise.allSettled([prepareCopyIcon(), import("../components/reading-actions")])
}

export function prepareReading(root: ParentNode) {
  if (!root.querySelector(".reading")) return
  const modules = []
  if (root.querySelector("[data-reading-actions]")) modules.push(import("../components/reading-actions"))
  if (root.querySelector('[data-reading-action="copy"]')) modules.push(prepareCopyIcon())
  if (root.querySelector("[data-article-toc]")) modules.push(import("../components/article-toc"))
  if (root.querySelector("[data-reading-scroll-controls]")) modules.push(import("../components/reading-scroll-controls"))
  if (root.querySelector(".reading .katex")) modules.push(import("./math-selection"))
  if (root.querySelector("[data-footnote-ref]")) modules.push(import("./footnote-feedback"))
  if (root.querySelector("[data-has-sidenotes]")) modules.push(loadSidenotes())
  if (root.querySelector("a[data-image-zoom]")) modules.push(import("./image-zoom"))
  return Promise.allSettled(modules)
}

// A fragment has no ReadingScripts.astro. Wait briefly for layout-affecting
// features missing from the live document before inserting the month.
const fragmentLayoutFeatures = [
  ["[data-has-sidenotes]", loadSidenotes],
  ["[data-has-code-folds]", () => import("./reading-code.client")],
  ["[data-has-images]", () => import("./reading-images.client")]
] as const

export function prepareReadingFragment(root: HTMLElement) {
  void prepareReading(root)
  const missing = fragmentLayoutFeatures.filter(([selector]) => !hasReadingFeature(selector) && root.querySelector(selector))
  return Promise.allSettled(missing.map(([, load]) => load()))
}
