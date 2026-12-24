export type ColorMode = "system" | "light" | "dark"

export type FontSize = 14 | 15 | 16 | 17 | 18

export interface Appearance {
  mode: ColorMode
  palette: string
  size: FontSize
}

export interface ThemeColors {
  light: string
  dark: string
}

export interface AppearanceStore {
  read: () => Appearance
  subscribe: (listener: () => void) => () => void
  update: (change: Partial<Appearance>) => void
}

declare global {
  interface Window {
    yinyangAppearance?: AppearanceStore
  }
}

interface SwapEvent extends Event {
  newDocument: Document
}

export function startAppearance(palettes: readonly string[], initial: Appearance) {
  if (window.yinyangAppearance) return
  const key = "yinyang:appearance"
  const media = matchMedia("(prefers-color-scheme: dark)")
  const themeColors: ThemeColors = {
    light: document.querySelector<HTMLMetaElement>('meta[name="theme-color"][media*="light"]')?.content || "#fcf8f0",
    dark: document.querySelector<HTMLMetaElement>('meta[name="theme-color"][media*="dark"]')?.content || "#1b1a1d"
  }
  const listeners = new Set<() => void>()
  const modes = ["system", "light", "dark"]
  const sizes = [14, 15, 16, 17, 18]
  const stored = () => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null")
      if (value && typeof value === "object") return value as Partial<Appearance>
      return { mode: localStorage.getItem("theme") as ColorMode | undefined, palette: localStorage.getItem("palette") ?? undefined }
    } catch {
      return {}
    }
  }
  const normalize = (value: Partial<Appearance>): Appearance => ({
    mode: value.mode && modes.includes(value.mode) ? value.mode : initial.mode,
    palette: value.palette && palettes.includes(value.palette) ? value.palette : initial.palette,
    size: value.size && sizes.includes(value.size) ? value.size : initial.size
  })
  let current = normalize(stored())
  const apply = (root: HTMLElement) => {
    const doc = root.ownerDocument
    const scheme = doc.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
    const resolved = current.mode === "system" ? (media.matches ? "dark" : "light") : current.mode
    if (scheme) scheme.content = current.mode === "system" ? "light dark" : current.mode
    const lightTheme = doc.querySelector<HTMLMetaElement>('meta[name="theme-color"][media*="light"]')
    const darkTheme = doc.querySelector<HTMLMetaElement>('meta[name="theme-color"][media*="dark"]')
    if (lightTheme) lightTheme.content = current.mode === "system" ? themeColors.light : themeColors[resolved]
    if (darkTheme) darkTheme.content = current.mode === "system" ? themeColors.dark : themeColors[resolved]
    root.dataset.js = ""
    root.dataset.themeMode = current.mode
    root.dataset.theme = resolved
    root.dataset.palette = current.palette
    root.dataset.fontSize = String(current.size)
  }
  const notify = () => listeners.forEach((listener) => listener())
  window.yinyangAppearance = {
    read: () => current,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    update: (change) => {
      current = normalize({ ...current, ...change })
      apply(document.documentElement)
      try {
        localStorage.setItem(key, JSON.stringify(current))
      } catch {
        /* The live preference remains usable. */
      }
      notify()
    }
  }
  window.addEventListener("storage", (event) => {
    if ((event.key !== key && event.key !== null) || event.storageArea === window.sessionStorage) return
    current = normalize(stored())
    apply(document.documentElement)
    notify()
  })
  media.addEventListener("change", () => apply(document.documentElement))
  document.addEventListener("astro:before-swap", (event) => apply((event as SwapEvent).newDocument.documentElement))
  apply(document.documentElement)
}
