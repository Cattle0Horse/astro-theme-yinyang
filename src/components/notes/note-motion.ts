import type { PreviewLine } from "./note-preview"

const motions = new WeakMap<HTMLElement, Animation>()

function stop(element: HTMLElement) {
  motions.get(element)?.cancel()
  motions.delete(element)
}

function play(element: HTMLElement, frames: Keyframe[], duration: number, done?: () => void, delay = 0) {
  stop(element)
  const animation = element.animate(frames, { duration, delay, easing: "cubic-bezier(.35,0,.2,1)", fill: "both" })
  motions.set(element, animation)
  animation.onfinish = () => {
    if (motions.get(element) !== animation) return
    stop(element)
    done?.()
  }
  return animation
}

// Keep the hit area and the grip stationary while the track opens around the selected month.
export function revealMonthRail(rail: HTMLElement, axis: HTMLElement, links: HTMLAnchorElement[], signal: AbortSignal) {
  const entrance = [
    play(rail, [{ opacity: 0 }, { opacity: 1 }], 340, undefined, 100),
    // Leave room for the first and last tick to extend beyond the ends of the line.
    play(axis, [{ clipPath: "inset(var(--origin) -8px calc(100% - var(--origin)) -8px)" }, { clipPath: "inset(-5px -8px)" }], 420, undefined, 135)
  ]
  for (const link of links) {
    if (!link.offsetHeight) continue
    entrance.push(play(link, [{ offset: 0, opacity: 0, translate: "0 " + -Number(link.dataset.step) * 8 + "px" }], 260, undefined, 220))
  }
  const listeners = new AbortController()

  function finish() {
    listeners.abort()
    signal.removeEventListener("abort", finish)
    for (const element of [rail, axis, ...links]) stop(element)
  }

  signal.addEventListener("abort", finish, { once: true })
  for (const type of ["pointerdown", "focusin", "wheel", "touchstart", "keydown"]) document.addEventListener(type, finish, { capture: true, passive: true, signal: listeners.signal })
  void Promise.allSettled(entrance.map((animation) => animation.finished)).then(finish)
}

function visibleEntries(panel: HTMLElement) {
  const entries = panel.getElementsByClassName("note-entry") as HTMLCollectionOf<HTMLElement>
  let start = 0
  let end = entries.length
  while (start < end) {
    const middle = Math.floor((start + end) / 2)
    if (entries[middle]!.getBoundingClientRect().bottom <= 0) start = middle + 1
    else end = middle
  }
  const visible: HTMLElement[] = []
  for (let i = start; i < entries.length; i++) {
    const entry = entries[i]!
    if (entry.getBoundingClientRect().top >= innerHeight) break
    visible.push(entry)
  }
  return visible
}

// Even a very large month only animates the visible bodies.
export function transitionViews(panel: HTMLElement, change: (visible: Set<HTMLElement>) => void) {
  const before = new Set(visibleEntries(panel))
  change(before)
  for (const entry of visibleEntries(panel)) {
    if (!before.has(entry))
      play(
        entry,
        [
          { opacity: 0, translate: "0 8px" },
          { opacity: 1, translate: "0 0" }
        ],
        220
      )
  }
}

function linePosition({ paragraph, excerpt }: PreviewLine, entry: DOMRect) {
  const visible = excerpt && !excerpt.hidden && !motions.has(excerpt) ? excerpt : paragraph
  const rect = visible.getBoundingClientRect()
  return { x: rect.left - entry.left, y: rect.top - entry.top }
}

type Position = ReturnType<typeof linePosition>

// The two text layers follow one path. The inset keeps a preceding heading
// or quote border inside the body while it slides into view.
function moveLine(body: HTMLElement, excerpt: HTMLElement, full: Position, start: Position, end: Position, opacity: number, open: boolean, duration: number) {
  function contentFrame(position: Position, alpha: number) {
    const x = position.x - full.x
    const y = position.y - full.y
    return { translate: x + "px " + y + "px", clipPath: `inset(${Math.max(0, -y)}px 0 0 ${Math.max(0, -x)}px)`, opacity: alpha }
  }

  function previewFrame(position: Position, alpha: number) {
    return { translate: position.x + "px " + position.y + "px", opacity: 1 - alpha }
  }

  excerpt.setAttribute("aria-hidden", "true")
  excerpt.hidden = false
  const target = open ? 1 : 0
  play(body, [contentFrame(start, opacity), contentFrame(end, target)], duration)
  play(excerpt, [previewFrame(start, opacity), previewFrame(end, target)], duration)
}

// A single paragraph already is the preview. Keep its first line fully opaque
// while the clipping edge moves down and the right-hand fade slides away.
function revealParagraph(body: HTMLElement, start: string, open: boolean, duration: number) {
  const frame = (maskPosition: string) => ({ maskPosition, maskSize: "calc(100% + 2.5em) 100%", maskImage: "var(--note-line-mask)" })
  play(body, [frame(start), frame(open ? "0% 0%" : "100% 0%")], duration)
}

export interface Disclosure {
  animate: boolean
  element: HTMLElement
  body: HTMLElement
  line?: PreviewLine
  display: (open: boolean) => void
}

function settleDisclosure({ element, body, line, display }: Disclosure, open: boolean) {
  stop(element)
  if (body !== element) stop(body)
  if (line?.excerpt) {
    stop(line.excerpt)
    line.excerpt.removeAttribute("aria-hidden")
  }
  display(open)
}

function snapshot(change: Disclosure) {
  const { element, body, line } = change
  const bounds = element.getBoundingClientRect()
  const position = line?.excerpt && linePosition(line, bounds)
  const current = motions.has(body) ? getComputedStyle(body) : undefined
  return { change, bounds, position, opacity: current?.opacity, mask: current?.maskPosition }
}

// Read each layout once for the whole visible batch. A reversal starts at the
// live position and opacity, even when the previous transition is unfinished.
export function resizeDisclosures(changes: Disclosure[], open: boolean) {
  const starts = changes.filter((change) => change.animate).map(snapshot)
  for (const change of changes) settleDisclosure(change, open)
  const animations = starts.flatMap((start) => {
    const { change, bounds } = start
    const after = change.element.getBoundingClientRect()
    const limit = innerHeight + Math.max(0, -bounds.top)
    const from = Math.min(bounds.height, limit)
    const to = Math.min(after.height, limit)
    const distance = Math.abs(to - from)
    if (distance < 1 || bounds.top > innerHeight || bounds.bottom < 0) return []
    const end = change.line?.excerpt && linePosition(change.line, after)
    return [{ ...start, from, to, end, full: end, duration: Math.min(380, 165 + Math.sqrt(distance) * 7) }]
  })

  // A closing entry needs its full content in place until the last frame.
  if (!open) {
    for (const { change } of animations) change.display(true)
    for (const step of animations) {
      const { line, element } = step.change
      if (line?.excerpt) step.full = linePosition(line, element.getBoundingClientRect())
    }
  }

  for (const step of animations) {
    const { change, position, end, full, duration, from, to } = step
    const { element, body, line } = change
    const opacity = step.opacity !== undefined ? Number(step.opacity) : open ? 0 : 1
    if (line?.excerpt && position && end && full) {
      moveLine(body, line.excerpt, full, position, end, opacity, open, duration)
    } else if (line) revealParagraph(body, step.mask ?? (open ? "100% 0%" : "0% 0%"), open, duration)
    else if (body !== element) play(body, [{ opacity }, { opacity: open ? 1 : 0 }], duration)

    const frame = (height: number, alpha: number) => ({ height: height + "px", overflow: "clip", opacity: body === element ? alpha : 1 })
    play(element, [frame(from, opacity), frame(to, open ? 1 : 0)], duration, () => settleDisclosure(change, open))
  }
}

export function leaveMonth(group: HTMLElement) {
  return play(group, [{ opacity: 1 }, { opacity: 0.2 }], 110)
}

export function revealMonth(group: HTMLElement, direction: number) {
  const dock = group.querySelector<HTMLElement>(".month-dock")!
  const entries = visibleEntries(group)
  const visible = [dock, ...entries.flatMap((entry) => (entry.previousElementSibling ? [entry] : [entry.closest(".journal-day")!.querySelector<HTMLElement>(".day-mark")!, entry]))]
  for (const [i, element] of visible.entries()) {
    play(
      element,
      [
        { opacity: 0, translate: "0 " + direction * 12 + "px" },
        { opacity: 1, translate: "0 0" }
      ],
      245,
      undefined,
      Math.min(i * 24, 100)
    )
  }
}
