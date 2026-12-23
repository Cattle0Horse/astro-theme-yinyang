interface FeatureEntry {
  update: (root?: ParentNode | null) => void
  dispose: () => void
  fallback: boolean
}

function registryKey(selector: string) {
  return Symbol.for("yinyang.reading:" + selector)
}

export function hasReadingFeature(selector: string) {
  const existing = Reflect.get(document, registryKey(selector)) as FeatureEntry | undefined
  return Boolean(existing && !existing.fallback)
}

export function installReadingFeature(selector: string, mount: (article: HTMLElement) => (() => void) | undefined, options?: { fallback?: boolean }) {
  const installed = registryKey(selector)
  const fallback = Boolean(options?.fallback)
  const existing = Reflect.get(document, installed) as FeatureEntry | undefined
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
    Reflect.deleteProperty(document, installed)
  }

  const entry: FeatureEntry = { update, dispose, fallback }
  Reflect.set(document, installed, entry)
  document.addEventListener("astro:after-swap", () => update(), { signal: listeners.signal })
  document.addEventListener("yinyang:reading-update", (event) => update((event as CustomEvent<ParentNode | null>).detail), { signal: listeners.signal })
  update()
}

// A removal-only update releases detached entries without rescanning the document.
export function refreshReadingFeatures(root: ParentNode | null) {
  document.dispatchEvent(new CustomEvent("yinyang:reading-update", { detail: root }))
}
