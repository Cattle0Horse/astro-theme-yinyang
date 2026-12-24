import { prepareCopyIcon } from "../reading/copy-state"
import { hasReadingFeature } from "./feature-registry"

const loadSidenotes = () => import("../sidenotes/reader").then((module) => module.installSidenotes())
const loadReadingActions = () => import("../reading/actions").then((module) => module.installReadingActions())

// Start the known detail-page controls while Astro is still fetching the page.
export function preloadReadingActions() {
  return Promise.allSettled([prepareCopyIcon(), loadReadingActions()])
}

export function prepareReading(root: ParentNode) {
  if (!root.querySelector(".reading")) return
  const modules = []
  if (root.querySelector("[data-reading-actions]")) modules.push(loadReadingActions())
  if (root.querySelector('[data-reading-action="copy"]')) modules.push(prepareCopyIcon())
  if (root.querySelector("[data-article-toc]")) modules.push(import("../reading/article-toc").then((module) => module.installArticleToc()))
  if (root.querySelector("[data-reading-scroll-controls]")) modules.push(import("../reading/scroll-controls").then((module) => module.installScrollControls()))
  if (root.querySelector(".reading .katex")) modules.push(import("../reading/math-selection").then((module) => module.installMathSelection()))
  if (root.querySelector("[data-footnote-ref]")) modules.push(import("../annotations/footnote-feedback").then((module) => module.installFootnoteFeedback()))
  if (root.querySelector("[data-has-sidenotes]")) modules.push(loadSidenotes())
  if (root.querySelector("a[data-image-zoom]")) modules.push(import("../images/zoom"))
  return Promise.allSettled(modules)
}

// A fragment has no ReadingScripts.astro. Wait briefly for layout-affecting
// features missing from the live document before inserting the month.
const fragmentLayoutFeatures = [
  ["[data-has-sidenotes]", loadSidenotes],
  ["[data-has-code-folds]", () => import("../reading/code-block").then((module) => module.installCodeFolds())],
  ["[data-has-images]", () => import("../images/reader").then((module) => module.installImages())]
] as const

export function prepareReadingFragment(root: HTMLElement) {
  void prepareReading(root)
  const missing = fragmentLayoutFeatures.filter(([selector]) => !hasReadingFeature(selector) && root.querySelector(selector))
  return Promise.allSettled(missing.map(([, load]) => load()))
}
