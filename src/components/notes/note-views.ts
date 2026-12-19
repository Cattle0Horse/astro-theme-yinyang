import { resizeDisclosure, transitionViews, type PreviewLine } from "./note-motion"
import { createViewIcons } from "./view-icons"

export interface ViewState {
  brief: Set<string>
  closed: Set<string>
}

interface Item {
  entry: HTMLElement
  body: HTMLElement
  key: string
  button: HTMLButtonElement
  line?: PreviewLine
}

function prepareItem(entry: HTMLElement): Item {
  const body = entry.querySelector<HTMLElement>(".reading")!
  const button = entry.querySelector<HTMLButtonElement>(".entry-toggle")!
  const item: Item = { entry, body, button, key: entry.dataset.entryPreview! }
  const media = body.querySelector("img,video,audio,iframe,svg,table,figure,canvas,hr,.katex-display")
  if (!media && !body.textContent?.trim()) return item
  if (!entry.querySelector(".note-entry-title")) {
    const paragraph = body.querySelector("p")
    if (!media && body.childElementCount === 1 && paragraph && body.firstElementChild === paragraph) {
      item.line = { paragraph }
      entry.dataset.wrapCheck = ""
      return item
    }
    const text = paragraph?.textContent?.trim()
    if (paragraph && text) {
      const excerpt = document.createElement("div")
      excerpt.className = "brief-excerpt"
      excerpt.hidden = true
      excerpt.textContent = text
      body.after(excerpt)
      item.line = { paragraph, excerpt }
    }
  }
  button.hidden = false
  return item
}

function hideBody(body: HTMLElement, hide: boolean) {
  if (hide) body.setAttribute("hidden", "onbeforematch" in body ? "until-found" : "")
  else body.removeAttribute("hidden")
}

// Preview is transient. Crossing from the button into the body keeps it open.
function hoverPreview(panel: HTMLElement, items: Map<HTMLElement, Item>, state: ViewState, paint: (item: Item, brief: boolean, animate: boolean) => void, signal: AbortSignal) {
  let timer = 0
  let active: Item | undefined
  let returning: Item | undefined
  const cancelTimer = () => window.clearTimeout(timer)

  function dismiss(animate = false, keep?: Item) {
    cancelTimer()
    const item = active
    if (!item) return
    active = undefined
    const rect = item.entry.getBoundingClientRect()
    delete item.entry.dataset.peeking
    if (item === keep) return
    returning = animate && rect.bottom > 0 ? item : undefined
    paint(item, state.brief.has(item.key), animate && rect.bottom > 0)
    if (rect.bottom <= 0 && item.entry.isConnected) window.scrollBy(0, item.entry.getBoundingClientRect().height - rect.height)
  }

  function queueClose() {
    cancelTimer()
    timer = window.setTimeout(() => {
      if (active && !active.entry.matches(":hover") && !active.body.contains(document.activeElement)) dismiss(true)
    }, 130)
  }

  panel.addEventListener(
    "pointerover",
    (event) => {
      if (event.pointerType !== "mouse" || event.buttons || !(event.target instanceof Element)) return
      const entry = event.target.closest<HTMLElement>(".note-entry")
      const item = entry && items.get(entry)
      if (!item) return
      if (item === active) {
        cancelTimer()
        return
      }
      if (item === returning && !item.entry.hasAttribute("data-brief") && state.brief.has(item.key)) {
        cancelTimer()
        returning = undefined
        active = item
        item.entry.dataset.peeking = ""
        paint(item, false, true)
        return
      }
      if (!event.target.closest(".entry-toggle") || !state.brief.has(item.key)) return
      dismiss()
      timer = window.setTimeout(() => {
        if (!item.button.matches(":hover") || !state.brief.has(item.key)) return
        returning = undefined
        active = item
        item.entry.dataset.peeking = ""
        paint(item, false, true)
      }, 180)
    },
    { signal }
  )
  panel.addEventListener(
    "pointerout",
    (event) => {
      const next = event.relatedTarget
      if (active) {
        if (!(next instanceof Node) || !active.entry.contains(next)) queueClose()
      } else if (event.target instanceof Element && event.target.closest(".entry-toggle")) cancelTimer()
    },
    { signal }
  )
  panel.addEventListener(
    "focusout",
    () => {
      if (active) queueClose()
    },
    { signal }
  )
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") return
      if (active?.body.contains(document.activeElement)) active.button.focus({ preventScroll: true })
      dismiss(true)
    },
    { signal }
  )
  window.addEventListener(
    "scroll",
    () => {
      if (!active) cancelTimer()
    },
    { passive: true, signal }
  )
  signal.addEventListener("abort", cancelTimer)
  return dismiss
}

export function mountNoteMonth(
  group: HTMLElement,
  state: ViewState,
  maintain: (anchor: HTMLElement, update: () => void) => void,
  locate: (day: HTMLElement) => void,
  readingAnchor: () => HTMLElement
) {
  const controller = new AbortController()
  const { signal } = controller
  const month = group.dataset.month!
  const dock = group.querySelector<HTMLElement>(".month-dock")!
  const disclosure = group.querySelector<HTMLButtonElement>(".one-month")!
  const panel = group.querySelector<HTMLElement>(".month-entries")!
  const mode = group.querySelector<HTMLButtonElement>(".month-view")!
  const items = new Map([...group.querySelectorAll<HTMLElement>(".note-entry")].map((entry) => [entry, prepareItem(entry)]))
  const icon = createViewIcons(signal)
  const dismiss = hoverPreview(panel, items, state, paint, signal)

  function paint(item: Item, brief: boolean, animate = false) {
    item.button.setAttribute("aria-expanded", String(!brief))
    icon(item.button, brief ? "right" : "down", animate)
    resizeDisclosure(
      item.entry,
      !brief,
      (open) => {
        item.entry.toggleAttribute("data-brief", !open)
        if (!item.line || item.line.excerpt) hideBody(item.body, !open)
        if (item.line?.excerpt) item.line.excerpt.hidden = open
      },
      animate,
      item.line
    )
  }

  function apply(item: Item, brief: boolean, animate = false) {
    if (brief && !item.button.hidden) state.brief.add(item.key)
    else state.brief.delete(item.key)
    paint(item, state.brief.has(item.key), animate)
  }

  function refresh() {
    let available = 0
    let count = 0
    for (const item of items.values()) {
      if (item.button.hidden) continue
      available++
      if (state.brief.has(item.key)) count++
    }
    const pressed = count === 0 ? "false" : count === available ? "true" : "mixed"
    const animate = !mode.hidden
    mode.hidden = available === 0 || state.closed.has(month)
    if (mode.getAttribute("aria-pressed") !== pressed) {
      mode.setAttribute("aria-pressed", pressed)
      icon(mode, pressed === "false" ? "list" : pressed === "true" ? "text" : "mixed", animate && !mode.hidden)
    }
  }

  function collapse(closed: boolean, animate = false) {
    if (closed) state.closed.add(month)
    else state.closed.delete(month)
    group.toggleAttribute("data-closed", closed)
    disclosure.setAttribute("aria-expanded", String(!closed))
    resizeDisclosure(panel, !closed, (open) => hideBody(panel, !open), animate)
    refresh()
  }

  const observer = new ResizeObserver((changes) => {
    if (state.closed.has(month)) return
    const pending = new Map<Item, boolean>()
    const overflow = new Map<Element, boolean>()
    for (const { target, contentRect } of changes) {
      if (!contentRect.width) continue
      if (target.classList.contains("brief-excerpt")) {
        overflow.set(target, target.scrollWidth > target.clientWidth + 1)
        continue
      }
      const item = items.get(target.closest<HTMLElement>(".note-entry")!)!
      const wraps = contentRect.height > parseFloat(getComputedStyle(target).lineHeight) + 1
      if (wraps === item.button.hidden) pending.set(item, wraps)
    }
    for (const [node, clipped] of overflow) node.toggleAttribute("data-overflow", clipped)
    if (!pending.size) return
    dismiss()
    const all = mode.getAttribute("aria-pressed") === "true"
    for (const [item, wraps] of pending) {
      item.button.hidden = !wraps
      apply(item, all || state.brief.has(item.key))
    }
    refresh()
  })
  // Measure all paragraphs before any writes that might invalidate layout.
  const wrapped: Item[] = []
  for (const item of items.values()) {
    if (!item.line) continue
    const { paragraph, excerpt } = item.line
    if (excerpt) observer.observe(excerpt)
    else {
      if (paragraph.offsetHeight > parseFloat(getComputedStyle(paragraph).lineHeight) + 1) wrapped.push(item)
      observer.observe(paragraph)
    }
  }
  for (const item of wrapped) item.button.hidden = false
  for (const item of items.values()) if (state.brief.has(item.key)) apply(item, true)

  panel.addEventListener(
    "click",
    (event) => {
      if (!(event.target instanceof Element)) return
      const toggle = event.target.closest<HTMLButtonElement>(".entry-toggle")
      if (toggle) {
        const item = items.get(toggle.closest<HTMLElement>(".note-entry")!)!
        dismiss(false, item)
        maintain(item.entry, () => apply(item, !state.brief.has(item.key), true))
        refresh()
        return
      }
      const mark = event.target.closest(".day-mark")
      if (mark) locate(mark.closest<HTMLElement>(".journal-day")!)
    },
    { signal }
  )

  disclosure.disabled = false
  collapse(state.closed.has(month))
  disclosure.addEventListener(
    "click",
    () => {
      dismiss()
      maintain(dock, () => collapse(!state.closed.has(month), true))
    },
    { signal }
  )
  mode.addEventListener(
    "click",
    () => {
      dismiss()
      transitionViews(panel, (visible) =>
        maintain(readingAnchor(), () => {
          const brief = mode.getAttribute("aria-pressed") === "false"
          for (const item of items.values()) {
            if (item.button.hidden || state.brief.has(item.key) === brief) continue
            apply(item, brief, visible.has(item.entry))
          }
          refresh()
        })
      )
    },
    { signal }
  )
  panel.addEventListener(
    "beforematch",
    (event) => {
      if (event.target instanceof Element) {
        const entry = event.target.closest<HTMLElement>(".note-entry")
        if (entry) apply(items.get(entry)!, false)
      }
      collapse(false)
    },
    { signal }
  )
  for (const button of group.querySelectorAll<HTMLButtonElement>(".day-mark")) {
    button.disabled = false
  }
  return {
    open: () => collapse(false),
    dispose() {
      observer.disconnect()
      controller.abort()
    }
  }
}
