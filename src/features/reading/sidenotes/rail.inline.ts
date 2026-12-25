import { installReadingFeature } from "../../../core/runtime/feature-registry"
import { createSidenoteRail } from "./rail"

function mountSidenoteRailFallback(article: HTMLElement) {
  const notes = [...article.querySelectorAll<HTMLDetailsElement>("details[data-sidenote]")]
  if (!notes.length) return
  const segments = [...article.querySelectorAll<HTMLElement>("[data-sidenote-refs]")]
  const idsFor = (segment?: HTMLElement) => segment?.dataset.sidenoteRefs?.split(" ") ?? []
  const rail = createSidenoteRail(article)
  const wide = matchMedia("(min-width: 78rem)")

  const paint = () => {
    rail.restore()
    if (wide.matches) {
      rail.show(notes, (id) => segments.find((segment) => idsFor(segment).includes(id)))
    } else {
      for (const note of notes) note.hidden = false
    }
  }

  const readingPosition = window.scrollY
  paint()
  if (window.scrollY !== readingPosition) window.scrollTo({ top: readingPosition, behavior: "instant" })

  const listeners = new AbortController()
  const { signal } = listeners
  wide.addEventListener("change", paint, { signal })
  window.addEventListener("resize", rail.schedule, { signal })
  article.addEventListener("load", rail.schedule, { capture: true, signal })
  return () => {
    listeners.abort()
    rail.dispose()
    for (const note of notes) note.hidden = false
  }
}

installReadingFeature("[data-has-sidenotes]", mountSidenoteRailFallback, { fallback: true })
