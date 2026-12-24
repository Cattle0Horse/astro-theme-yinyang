import { FALLBACK_TIMEOUT_MS, resolveScenes, selectScene } from "./catalog"

const section = document.currentScript?.closest<HTMLElement>(".not-found")
if (section && section.dataset.nfState === "pending" && !section.dataset.nfSelected) {
  const enabled = resolveScenes(section.dataset.nfEnabled?.split(",").filter(Boolean) ?? [])
  const selected = selectScene(enabled, matchMedia("(max-width: 600px)").matches, new URL(location.href).searchParams.get("scene"))
  if (!selected) {
    section.dataset.nfState = "fallback"
  } else {
    section.dataset.nfSelected = selected
    const guard = new AbortController()
    const cleanup = () => {
      window.clearTimeout(timer)
      guard.abort()
    }
    const revealFallback = () => {
      cleanup()
      if (section.dataset.nfState !== "pending") return
      section.dataset.nfState = "fallback"
      section.dispatchEvent(new Event("nf:timeout"))
    }
    const timer = window.setTimeout(revealFallback, FALLBACK_TIMEOUT_MS)
    section.addEventListener("nf:settled", cleanup, { once: true, signal: guard.signal })
    section.addEventListener("astro:hydration-error", revealFallback, { once: true, signal: guard.signal })
    document.addEventListener("astro:before-swap", cleanup, { once: true, signal: guard.signal })
  }
}
