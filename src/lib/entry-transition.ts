import { supportsViewTransitions, type TransitionBeforePreparationEvent } from "astro:transitions/client"
import { cancelSharedEntryMotion, entryTagLink, interruptEntryEntrance, prepareEntryMotion } from "./entry-motion"
import { clearHeadingFeedback } from "./heading-feedback"
import { closeHeaderMenu, openHeaderMenu } from "../components/header-menu"
import { prepareReading, preloadReadingActions } from "./reading-resources"
import "./image-zoom-trigger"
import { beginNavigationLoading } from "./navigation-loading"
import { returnToPageStart } from "./reading-history"
import { prepareNoteNavigation } from "../components/notes/note-place"

void prepareReading(document)

let pendingNavigation: { href: string } | undefined

document.addEventListener(
  "click",
  (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null
    if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("data-astro-reload") || link.hasAttribute("download") || (link.target && link.target !== "_self")) return
    if (pendingNavigation?.href === link.href) {
      event.preventDefault()
      return
    }
    if (link.href.includes("#") || link.origin !== location.origin || link.pathname !== location.pathname || link.search !== location.search) return
    event.preventDefault()
    interruptEntryEntrance()
    clearHeadingFeedback()
    document.dispatchEvent(new Event("reading:reset"))
    closeHeaderMenu(link.closest<HTMLDetailsElement>(openHeaderMenu), true)
    returnToPageStart(new URL(link.href), Boolean(pendingNavigation))
  },
  { capture: true }
)

document.addEventListener("astro:before-preparation", (event) => {
  const preparation = event as TransitionBeforePreparationEvent
  const { signal, to } = preparation
  const sourceTag = entryTagLink(preparation.sourceElement)
  if (!sourceTag && preparation.navigationType !== "traverse") {
    interruptEntryEntrance()
    cancelSharedEntryMotion()
  }
  const load = preparation.loader
  preparation.loader = async () => {
    const pending = { href: to.href }
    pendingNavigation = pending
    const endLoading = beginNavigationLoading()
    const finish = () => {
      if (pendingNavigation === pending) pendingNavigation = undefined
      endLoading()
      signal.removeEventListener("abort", finish)
      document.removeEventListener("astro:after-swap", finish)
    }
    signal.addEventListener("abort", finish, { once: true })
    document.addEventListener("astro:after-swap", finish, { once: true, signal })
    try {
      const link = preparation.sourceElement
      if (link instanceof Element && link.closest("[data-entry-preview]")?.getAttribute("data-entry-preview") === to.pathname) {
        void preloadReadingActions()
      }
      await load()
      if (signal.aborted || preparation.defaultPrevented) return
      const reading = prepareReading(preparation.newDocument)
      if (reading) {
        // Slow optional modules must not hold the article behind the loading indicator.
        const budget = AbortSignal.timeout(150)
        const restore = prepareNoteNavigation(preparation.newDocument, preparation.navigationType === "traverse", signal, budget)
        const ready = restore ? Promise.allSettled([reading, restore]) : reading
        await Promise.race([ready, new Promise<Event>((resolve) => budget.addEventListener("abort", resolve, { once: true }))])
      }
      if (supportsViewTransitions && !signal.aborted && !preparation.defaultPrevented) {
        prepareEntryMotion(preparation, sourceTag)
      }
    } catch (error) {
      finish()
      throw error
    } finally {
      if (preparation.defaultPrevented) finish()
    }
  }
})
