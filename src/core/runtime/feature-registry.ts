import { deleteRegistry, emitAppEvent, onAppEvent, readRegistry, writeRegistry } from "./protocol"

interface FeatureEntry {
  update: (root?: ParentNode | null) => void
  dispose: () => void
  fallback: boolean
}

export function hasReadingFeature(selector: string) {
  const existing = readRegistry<FeatureEntry>(document, "reading-feature", selector)
  return Boolean(existing && !existing.fallback)
}

export function installReadingFeature(selector: string, mount: (article: HTMLElement) => (() => void) | undefined, options?: { fallback?: boolean }) {
  const fallback = Boolean(options?.fallback)
  const existing = readRegistry<FeatureEntry>(document, "reading-feature", selector)
  if (existing) {
    if (fallback || !existing.fallback) {
      existing.update()
      return
    }
    existing.dispose()
  }
  const articles = new Map<HTMLElement, (() => void) | undefined>()
  const listeners = new AbortController()

  function update(root: ParentNode | null = document) {
    for (const [article, dispose] of articles) {
      if (article.isConnected) continue
      dispose?.()
      articles.delete(article)
    }
    if (!root) return
    const targets = root instanceof HTMLElement && root.matches(selector) ? [root] : root.querySelectorAll<HTMLElement>(selector)
    for (const article of targets) {
      if (!articles.has(article)) articles.set(article, mount(article))
    }
  }

  function dispose() {
    listeners.abort()
    for (const [, cleanup] of articles) cleanup?.()
    articles.clear()
    deleteRegistry(document, "reading-feature", selector)
  }

  const entry: FeatureEntry = { update, dispose, fallback }
  writeRegistry(document, "reading-feature", entry, selector)
  document.addEventListener("astro:after-swap", () => update(), { signal: listeners.signal })
  onAppEvent(document, "yinyang:reading-update", (root) => update(root), { signal: listeners.signal })
  update()
}

// A removal-only update releases detached entries without rescanning the document.
export function refreshReadingFeatures(root: ParentNode | null) {
  emitAppEvent(document, "yinyang:reading-update", root)
}

type FragmentPreparer = (root: HTMLElement) => Promise<unknown> | undefined

let fragmentPreparer: FragmentPreparer | undefined

export function registerFragmentPreparer(preparer: FragmentPreparer) {
  fragmentPreparer = preparer
}

export function prepareReadingFragment(root: HTMLElement) {
  return fragmentPreparer?.(root)
}
