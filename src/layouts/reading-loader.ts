import { prepareCopyIcon } from "../features/reading/code/copy-state"
import { hasReadingFeature, registerFragmentPreparer } from "../core/runtime/feature-registry"

const loadSidenotes = () => import("../features/reading/sidenotes/reader").then((module) => module.installSidenotes())
const loadReadingActions = () => import("../features/reading/code/actions").then((module) => module.installReadingActions())

// Start the known detail-page controls while Astro is still fetching the page.
export function preloadReadingActions() {
  return Promise.allSettled([prepareCopyIcon(), loadReadingActions()])
}

export function prepareReading(root: ParentNode) {
  if (!root.querySelector(".reading")) return
  const modules = []
  if (root.querySelector("[data-reading-actions]")) modules.push(loadReadingActions())
  if (root.querySelector('[data-reading-action="copy"]')) modules.push(prepareCopyIcon())
  if (root.querySelector("[data-article-toc]")) modules.push(import("../features/reading/toc/article-toc").then((module) => module.installArticleToc()))
  if (root.querySelector("[data-reading-scroll-controls]")) modules.push(import("../features/reading/toc/scroll-controls").then((module) => module.installScrollControls()))
  if (root.querySelector(".reading .katex")) modules.push(import("../features/reading/code/math-selection").then((module) => module.installMathSelection()))
  if (root.querySelector("[data-footnote-ref]")) modules.push(import("../features/reading/annotations/footnote-feedback").then((module) => module.installFootnoteFeedback()))
  if (root.querySelector("[data-has-sidenotes]")) modules.push(loadSidenotes())
  if (root.querySelector("a[data-image-zoom]")) modules.push(import("../features/reading/images/zoom"))
  return Promise.allSettled(modules)
}

// A fragment has no ReadingScripts.astro. Wait briefly for layout-affecting
// features missing from the live document before inserting the month.
const fragmentLayoutFeatures = [
  ["[data-has-sidenotes]", loadSidenotes],
  ["[data-has-code-folds]", () => import("../features/reading/code/code-block").then((module) => module.installCodeFolds())],
  ["[data-has-images]", () => import("../features/reading/images/reader").then((module) => module.installImages())]
] as const

export function prepareReadingFragment(root: HTMLElement) {
  void prepareReading(root)
  const missing = fragmentLayoutFeatures.filter(([selector]) => !hasReadingFeature(selector) && root.querySelector(selector))
  return Promise.allSettled(missing.map(([, load]) => load()))
}

export function registerReadingFragmentPreparer() {
  registerFragmentPreparer(prepareReadingFragment)
}
