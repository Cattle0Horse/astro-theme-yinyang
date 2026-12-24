import type { TransitionBeforePreparationEvent, TransitionBeforeSwapEvent } from "astro:transitions/client"
import { matchNoteText } from "../components/notes/note-preview"

const root = document.documentElement
const sharedPart = "[data-entry-part], [data-entry-tag-heading], [data-entry-lead]"
let cleanupShared: (() => void) | undefined

interface EntryMotion {
  position: number[]
  velocity: number[]
}

function geometry(transform: string, width: string, height: string) {
  const matrix = new DOMMatrixReadOnly(transform === "none" ? undefined : transform)
  return [matrix.e, matrix.f, parseFloat(width), parseFloat(height)]
}

function groupEffect(name: string) {
  const pseudo = `::view-transition-group(${name})`
  return document
    .getAnimations()
    .map(({ effect }) => effect)
    .find((effect): effect is KeyframeEffect => effect instanceof KeyframeEffect && effect.pseudoElement === pseudo)
}

function keyframeGeometry(frame: ComputedKeyframe | undefined) {
  if (!frame) return
  const { transform, width, height } = frame
  if (typeof transform === "string" && typeof width === "string" && typeof height === "string") return geometry(transform, width, height)
}

function easingSlope(easing: string, progress: number) {
  const match = /^cubic-bezier\(([^)]+)\)$/u.exec(easing)
  if (!match) return 1
  const [x1, y1, x2, y2] = match[1].split(",").map(Number)
  let low = 0
  let high = 1
  for (let i = 0; i < 16; i++) {
    const t = (low + high) / 2
    const x = 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t ** 2 * (1 - t) + t ** 3
    if (x < progress) low = t
    else high = t
  }
  const t = (low + high) / 2
  const slope = (p1: number, p2: number) => 3 * (p1 * (1 - t) ** 2 + 2 * (p2 - p1) * t * (1 - t) + (1 - p2) * t ** 2)
  return slope(y1, y2) / slope(x1, x2)
}

function sampleEntryMotion(name: string): EntryMotion | undefined {
  const effect = groupEffect(name)
  if (!effect) return
  const style = getComputedStyle(root, `::view-transition-group(${name})`)
  const position = geometry(style.transform, style.width, style.height)
  if (!position.every(Number.isFinite)) return

  const { progress, activeDuration } = effect.getComputedTiming()
  const frames = effect.getKeyframes()
  const start = keyframeGeometry(frames[0])
  const end = keyframeGeometry(frames.at(-1))
  const rate =
    frames.length === 2 && typeof progress === "number" && typeof activeDuration === "number" && activeDuration > 0 ? easingSlope(frames[0].easing, progress) / activeDuration : 0
  return { position, velocity: start && end ? end.map((value, axis) => (value - start[axis]) * rate) : [0, 0, 0, 0] }
}

function continueEntryMotion(name: string, motion: EntryMotion) {
  const effect = groupEffect(name)
  if (!effect) return
  const frames = effect.getKeyframes()
  const destination = keyframeGeometry(frames.at(-1))
  const { activeDuration } = effect.getComputedTiming()
  if (!destination || typeof activeDuration !== "number") return
  // Keep the incoming velocity at the join and dissipate it as the path turns.
  effect.setKeyframes(
    Array.from({ length: 31 }, (_, index) => {
      const t = index / 30
      const blend = t * t * (3 - 2 * t)
      const carry = 55 * -Math.expm1((-t * activeDuration) / 55) * (1 - blend)
      const [x, y, width, height] = motion.position.map((value, axis) => value + (destination[axis] - value) * blend + motion.velocity[axis] * carry)
      return { transform: `translate(${x}px, ${y}px)`, width: Math.max(1, width) + "px", height: Math.max(1, height) + "px" }
    })
  )
}

export function entryTagLink(target: EventTarget | null | undefined) {
  return target instanceof Element ? target.closest<HTMLAnchorElement>("[data-entry-detail] a.tag-link") : null
}

function visibleBounds(element: HTMLElement) {
  const rect = element.getBoundingClientRect()
  const viewport = document.documentElement
  if (rect.width && rect.height && rect.right > 0 && rect.left < viewport.clientWidth && rect.bottom > 0 && rect.top < viewport.clientHeight) return rect
}

// Shared snapshots are painted above sticky headers. A title already behind
// the header must not reappear over it when the reader goes back.
function sharedBounds(element: HTMLElement) {
  const rect = visibleBounds(element)
  if (!rect) return
  const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
  // A brief can still be moving over its own paragraph with pointer-events: none.
  if (hit && !hit.closest(".site-header, .month-dock")) return rect
}

interface SharedPart {
  name: string
  from: HTMLElement
  to: HTMLElement
  resolveTarget?: () => HTMLElement
}

function entryParts(outgoing: Document, incoming: Document): SharedPart[] {
  const oldDetail = outgoing.querySelector<HTMLElement>("[data-entry-detail]")
  const newDetail = incoming.querySelector<HTMLElement>("[data-entry-detail]")
  if (oldDetail && newDetail) return []
  const detail = oldDetail ?? newDetail
  const key = detail?.dataset.entryDetail
  if (!detail || !key) return []
  const preview = (oldDetail ? incoming : outgoing).querySelector<HTMLElement>(`[data-entry-preview="${CSS.escape(key)}"]`)
  if (!preview) return []
  const parts: SharedPart[] = []

  function pair(name: string, label: HTMLElement, target: HTMLElement) {
    parts.push(oldDetail ? { name, from: target, to: label } : { name, from: label, to: target })
  }

  const label = preview.querySelector<HTMLElement>('[data-entry-part="title"]')
  const title = detail.querySelector<HTMLElement>('[data-entry-part="title"]')
  if (label && title) pair("entry-title", label, title)
  else if (title && preview.matches(".note-entry")) {
    const text = matchNoteText(preview, detail, title, !!oldDetail)
    if (text) {
      if (oldDetail) parts.push({ name: text.name, from: text.detail, to: preview, resolveTarget: text.visible })
      else parts.push({ name: text.name, from: text.visible(), to: text.detail })
    }
  }
  const time = preview.querySelector<HTMLElement>('[data-entry-part="time"]')
  const date = detail.querySelector<HTMLElement>('[data-entry-part="time"]')
  if (time && date) pair("entry-time", time, date)
  return parts
}

function share(element: HTMLElement, name: string) {
  if (name !== "entry-tag" && !element.matches(sharedPart)) element.dataset.entryLead = ""
  element.style.viewTransitionName = name
}

function release(element: HTMLElement) {
  delete element.dataset.entryLead
  element.style.removeProperty("view-transition-name")
}

function prepareOutgoingContent({ navigationType, signal }: TransitionBeforePreparationEvent) {
  // A history traversal restores one viewport. Keep its old background behind
  // the shared text so the restored page cannot flash through the old one.
  const restoring = navigationType === "traverse"
  const content = restoring ? root : document.querySelector<HTMLElement>("#main")
  if (!content) return
  content.style.viewTransitionName = restoring ? "reading-history" : "reading-outgoing"
  const cleanup = () => {
    content.style.removeProperty("view-transition-name")
    signal.removeEventListener("abort", cleanup)
    document.removeEventListener("astro:after-swap", cleanup)
  }
  signal.addEventListener("abort", cleanup, { once: true })
  document.addEventListener("astro:after-swap", cleanup, { once: true })
}

function prepareEntryTransition({ newDocument, signal, navigationType }: TransitionBeforePreparationEvent, sourceTag: HTMLAnchorElement | null) {
  const candidates = entryParts(document, newDocument)
  const tagHeading = sourceTag && newDocument.querySelector<HTMLElement>("[data-entry-tag-heading]")
  if (sourceTag && tagHeading) candidates.push({ name: "entry-tag", from: sourceTag, to: tagHeading })
  const continuing = cleanupShared && (tagHeading || navigationType === "traverse")
  const parts = candidates.flatMap((candidate) => {
    const { name, from } = candidate
    const motion = continuing && name !== "entry-tag" ? sampleEntryMotion(name) : undefined
    const before = sharedBounds(from)
    return before ? [{ ...candidate, before, motion }] : []
  })
  cancelSharedEntryMotion()
  if (!parts.length) return

  const cleanup = () => {
    if (cleanupShared !== cleanup) return
    cleanupShared = undefined
    signal.removeEventListener("abort", cleanup)
    for (const { from, to } of parts) {
      release(from)
      release(to)
    }
    if (parts.some(({ to }) => to.isConnected)) root.style.removeProperty("--entry-transition-duration")
  }
  cleanupShared = cleanup
  signal.addEventListener("abort", cleanup, { once: true })
  for (const { from, name } of parts) share(from, name)

  document.addEventListener(
    "astro:before-swap",
    (event) => {
      const { viewTransition } = event as TransitionBeforeSwapEvent
      signal.removeEventListener("abort", cleanup)
      // Astro restores the destination scroll position before capturing its snapshot.
      document.addEventListener(
        "astro:after-swap",
        () => {
          let distance = 0
          for (const part of parts) {
            if (part.resolveTarget) part.to = part.resolveTarget()
            const { to, before, name, motion } = part
            const after = sharedBounds(to)
            if (!after) continue
            share(to, name)
            distance = Math.max(distance, Math.hypot(after.left - (motion?.position[0] ?? before.left), after.top - (motion?.position[1] ?? before.top)))
          }
          root.style.setProperty("--entry-transition-duration", Math.min(420, Math.round(180 + distance * 0.8)) + "ms")
        },
        { once: true, signal }
      )
      void viewTransition.ready.then(
        () => {
          for (const { name, motion, to } of parts) {
            if (motion && to.style.viewTransitionName === name) continueEntryMotion(name, motion)
          }
        },
        () => {}
      )
      void viewTransition.finished.then(cleanup, cleanup)
    },
    { once: true, signal }
  )
}

function animateEntrance() {
  const candidates = document.querySelectorAll<HTMLElement>(
    "#main .article-heading, #main .article > .reading > *, #main .article-edit, #main .timeline-group > .timeline-heading, #main .month-heading-row, #main .day-mark, #main .timeline-item, #main .section-title, #main .notes-pagination, #main .tag-list > li"
  )
  const animations: Animation[] = []
  for (const element of candidates) {
    if (element.closest("[hidden]") || !visibleBounds(element)) continue
    if (element.matches(sharedPart)) continue
    if (!element.matches(".article-heading") && [...element.querySelectorAll<HTMLElement>(sharedPart)].some((part) => part.style.viewTransitionName)) continue
    const delay = 80 + Math.min(animations.length * 45, 240)
    animations.push(
      element.animate(
        [
          { opacity: 0, translate: "0 24px" },
          { opacity: 1, translate: "0 0" }
        ],
        { delay, duration: 420, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" }
      )
    )
  }
  for (const toc of document.querySelectorAll<HTMLElement>("#main :is(.toc-desktop, .toc-open)")) {
    if (!visibleBounds(toc)) continue
    animations.push(
      toc.animate(
        [
          { opacity: 0, translate: "0 24px" },
          { opacity: 1, translate: "0 0" }
        ],
        { delay: 215, duration: 420, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" }
      )
    )
    if (!toc.matches(".toc-desktop")) continue
    const scroller = toc.querySelector("[data-toc-scroll]")?.getBoundingClientRect()
    let index = 0
    for (const link of toc.querySelectorAll<HTMLElement>(".toc-links a")) {
      const bounds = visibleBounds(link)
      if (!bounds || !scroller || bounds.bottom <= scroller.top || bounds.top >= scroller.bottom) continue
      animations.push(
        link.animate(
          [
            { opacity: 0, translate: "12px 8px" },
            { opacity: 1, translate: "0 0" }
          ],
          { delay: 215 + Math.min(index++ * 35, 240), duration: 360, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" }
        )
      )
    }
    const indicator = toc.querySelector<HTMLElement>(".toc-indicator")
    if (indicator)
      animations.push(
        indicator.animate(
          [
            { opacity: 0, scale: "1 0" },
            { opacity: 1, scale: "1 1" }
          ],
          { delay: 275, duration: 220, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" }
        )
      )
  }
  return animations
}

export function prepareEntryMotion(preparation: TransitionBeforePreparationEvent, sourceTag: HTMLAnchorElement | null) {
  prepareOutgoingContent(preparation)
  if (!preparation.to.hash) prepareEntryTransition(preparation, sourceTag)
}

export function cancelSharedEntryMotion() {
  cleanupShared?.()
}

const interruptEvents = ["wheel", "touchmove"] as const
let stopEntrance: (() => void) | undefined

export function interruptEntryEntrance() {
  stopEntrance?.()
}

function monthRailAnimations() {
  const rail = document.querySelector<HTMLElement>("#main .month-rail")
  return rail ? rail.getAnimations({ subtree: true }).filter((animation) => animation instanceof CSSAnimation) : []
}

document.addEventListener("astro:before-swap", (event) => {
  const { viewTransition, signal, to, navigationType, newDocument } = event as TransitionBeforeSwapEvent
  if (signal.aborted) return
  const restoring = navigationType === "traverse"
  if (restoring) newDocument.body.dataset.restored = ""
  else if (!to.hash) newDocument.body.dataset.entering = ""
  interruptEntryEntrance()
  let animations: Animation[] = []
  let swapped = false
  const listeners = new AbortController()
  const abortBeforeSwap = () => {
    if (!swapped) stop()
  }
  const cleanup = () => {
    listeners.abort()
    signal.removeEventListener("abort", abortBeforeSwap)
    if (stopEntrance === stop) stopEntrance = undefined
  }
  const stop = () => {
    animations.forEach((animation) => animation.cancel())
    if (swapped) for (const animation of monthRailAnimations()) animation.finish()
    viewTransition.skipTransition()
    cleanup()
  }
  stopEntrance = stop
  signal.addEventListener("abort", abortBeforeSwap, { once: true })
  for (const type of interruptEvents) document.addEventListener(type, stop, { capture: true, passive: true, signal: listeners.signal })
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Enter" || !entryTagLink(event.target)) stop()
    },
    { capture: true, signal: listeners.signal }
  )
  document.addEventListener(
    "click",
    (event) => {
      if (!entryTagLink(event.target) && (event.detail === 0 || (event.target instanceof Element && event.target.closest("a[href]")))) stop()
    },
    { capture: true, passive: true, signal: listeners.signal }
  )
  // An in-page history jump has no swap to stop the entrance. On a page
  // change, let the next transition sample any title still in flight.
  window.addEventListener(
    "popstate",
    () => {
      if (location.pathname === to.pathname && location.search === to.search) stop()
    },
    { signal: listeners.signal }
  )
  document.addEventListener(
    "astro:after-swap",
    () => {
      swapped = true
      // Let the other swap handlers mark the shared elements before choosing what slides in.
      queueMicrotask(() => {
        if (listeners.signal.aborted) return
        const waiting: Promise<unknown>[] = [viewTransition.finished]
        if (restoring) {
          // Fade the live content beneath the sticky header. Astro simulates
          // the transition when a browser swipe already supplied the motion.
          const content = document.getElementById("main")
          if (content && typeof ViewTransition !== "undefined" && viewTransition instanceof ViewTransition) {
            animations.push(content.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 170, delay: 30, easing: "ease-in-out", fill: "backwards" }))
          }
        } else if (!to.hash) {
          animations = animateEntrance()
          waiting.push(...monthRailAnimations().map((animation) => animation.finished))
        }
        waiting.push(...animations.map((animation) => animation.finished))
        void Promise.allSettled(waiting).then(cleanup)
      })
    },
    { once: true, signal: listeners.signal }
  )
})
