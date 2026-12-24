import { readHistoryState } from "../../lib/client/runtime/protocol"
import { measureNoteLines, prepareMonthLayout, stickyHeaderHeight } from "./month-layout"
import { saveMonthSnapshot } from "./month-snapshot"

// The parser runs this before deferred modules on a direct visit. Client
// navigations restore the destination during Astro's swap instead.
const stream = document.currentScript?.closest<HTMLElement>(".note-stream")
if (stream && document.readyState === "loading") {
  const initial = stream.querySelector<HTMLElement>(".note-month")!
  saveMonthSnapshot(initial)
  const list = initial.parentElement!
  // Hold only the start of the existing fade, never the page or the rail.
  // A streamed document may already be on screen by the time this script runs.
  if (!performance.getEntriesByName("first-contentful-paint").length) list.dataset.preparing = ""
  void prepareMonthLayout(initial).finally(() => {
    if (initial.querySelector<HTMLButtonElement>(".month-view")?.disabled) measureNoteLines(initial)
    delete list.dataset.preparing
  })
  stream.dataset.initialized = ""
  if (!stream.hasAttribute("data-at-start") && !scrollY && !location.hash && !readHistoryState().notePlace) {
    const inset = stickyHeaderHeight(document.querySelector<HTMLElement>(".site-header")!)
    document.documentElement.style.setProperty("--notes-header", inset + "px")
    window.scrollTo(0, initial.getBoundingClientRect().top - inset)
  }
}
