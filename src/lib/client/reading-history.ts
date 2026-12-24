import { navigate } from "astro:transitions/client"

interface ScrollPosition {
  scrollX: number
  scrollY: number
}

// The Astro router keys its saved positions by index and reads scrollX/scrollY during traversal.
interface ReadingHistoryState extends Partial<ScrollPosition> {
  index?: number
  yinyangReadingEntry?: string
}

const interruptedPositions = new Map<string, ScrollPosition>()
let nextEntry = 0

function position(): ScrollPosition {
  return { scrollX, scrollY }
}

function currentState(): ReadingHistoryState {
  return history.state ?? {}
}

export function returnToPageStart(url: URL, navigationPending: boolean) {
  if (location.hash) history.replaceState(history.state, "", url)
  window.scrollTo({ top: 0, left: 0, behavior: "instant" })
  if (!navigationPending) return
  // Astro aborts the previous load when starting an in-page navigation.
  const cancellation = new URL("#yinyang-cancel-navigation", url)
  void navigate(cancellation.href, { history: "replace" }).then(() => {
    if (location.href === cancellation.href) history.replaceState(history.state, "", url)
  })
}

// Each manual entry needs its own key for interrupted scrolls, even when
// Astro keeps the same router index while a list changes its URL in place.
export function pushReadingEntry(url: string, changes: Partial<ReadingHistoryState>) {
  const next = { ...currentState(), ...changes, yinyangReadingEntry: newEntryKey() }
  history.pushState(next, "", url)
  return next
}

export function pushReadingFragment(link: HTMLAnchorElement) {
  if (link.hash === location.hash) return
  const state = { ...currentState(), ...position() }
  history.replaceState(state, "")
  const next = pushReadingEntry(link.href, { index: (state.index ?? 0) + 1 })
  // Synchronize Astro without triggering the native jump before the scroll animation.
  window.dispatchEvent(new PopStateEvent("popstate", { state: next }))
}

function newEntryKey() {
  return performance.timeOrigin + ":" + ++nextEntry
}

window.addEventListener(
  "popstate",
  (event) => {
    if (!event.isTrusted) return
    const state = currentState()
    const key = state.yinyangReadingEntry
    if (!key) return
    const saved = interruptedPositions.get(key)
    if (!saved) return
    interruptedPositions.delete(key)
    history.replaceState({ ...state, ...saved }, "")
    // The router may already have read the original position for this traversal.
    requestAnimationFrame(() => {
      if (currentState().yinyangReadingEntry === key) window.scrollTo({ left: saved.scrollX, top: saved.scrollY, behavior: "instant" })
    })
  },
  // Astro reads history.state in its bubble-phase listener.
  { capture: true }
)

export function trackReadingHistory(signal: AbortSignal, stop: () => void) {
  const state = currentState()
  const entry = state.yinyangReadingEntry ?? newEntryKey()
  if (history.state && !state.yinyangReadingEntry) history.replaceState({ ...state, yinyangReadingEntry: entry }, "")
  let last = position()
  document.addEventListener("astro:before-swap", stop, { signal })
  window.addEventListener(
    "scrollend",
    (event) => {
      // The instant steps of an ongoing animation can each emit scrollend.
      if (event.target === document) event.stopImmediatePropagation()
    },
    { capture: true, signal }
  )
  window.addEventListener(
    "popstate",
    (event) => {
      if (!event.isTrusted) return
      interruptedPositions.set(entry, last)
      stop()
    },
    { capture: true, signal }
  )
  return {
    record() {
      last = position()
    },
    save() {
      const current = currentState()
      if (current.yinyangReadingEntry === entry && (current.scrollX !== last.scrollX || current.scrollY !== last.scrollY)) {
        history.replaceState({ ...current, ...last }, "")
      }
    }
  }
}
