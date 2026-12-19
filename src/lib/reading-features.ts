function registryKey(selector: string) {
  return Symbol.for("yinyang.reading:" + selector)
}

export function hasReadingFeature(selector: string) {
  return Reflect.has(document, registryKey(selector))
}

export function installReadingFeature(selector: string, mount: (article: HTMLElement) => (() => void) | undefined) {
  const installed = registryKey(selector)
  const existing = Reflect.get(document, installed)
  if (typeof existing === "function") {
    existing()
    return
  }
  const articles = new Map<HTMLElement, (() => void) | undefined>()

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

  Reflect.set(document, installed, update)
  document.addEventListener("astro:after-swap", () => update())
  document.addEventListener("yinyang:reading-update", (event) => update((event as CustomEvent<ParentNode | null>).detail))
  update()
}

// A removal-only update releases detached entries without rescanning the document.
export function refreshReadingFeatures(root: ParentNode | null) {
  document.dispatchEvent(new CustomEvent("yinyang:reading-update", { detail: root }))
}
