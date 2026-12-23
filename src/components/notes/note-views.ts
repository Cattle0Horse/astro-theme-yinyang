import type { ViewState } from "./note-place"
import { measureNoteLines } from "./month-layout"
import { resizeDisclosures, transitionViews, type Disclosure } from "./note-motion"
import { prepareItem, type NoteItem } from "./note-preview"
import { createViewIcons } from "./view-icons"

function hideBody(body: HTMLElement, hide: boolean) {
  if (hide) body.setAttribute("hidden", "onbeforematch" in body ? "until-found" : "")
  else body.removeAttribute("hidden")
}

// Preview is transient. Crossing from the button into the body keeps it open.
function hoverPreview(panel: HTMLElement, items: Map<HTMLElement, NoteItem>, state: ViewState, paint: (item: NoteItem, brief: boolean, animate: boolean) => void, signal: AbortSignal) {
  let timer = 0
  let active: NoteItem | undefined
  let returning: NoteItem | undefined
  let pendingScrollY: number | undefined
  const cancelTimer = () => {
    window.clearTimeout(timer)
    pendingScrollY = undefined
  }

  function dismiss(animate = false, keep?: NoteItem) {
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
      pendingScrollY = window.scrollY
      timer = window.setTimeout(() => {
        pendingScrollY = undefined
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
      if (event.key !== "Escape" || !active) return
      event.preventDefault()
      if (active.body.contains(document.activeElement)) active.button.focus({ preventScroll: true })
      dismiss(true)
    },
    { signal }
  )
  window.addEventListener(
    "scroll",
    () => {
      if (!active && pendingScrollY !== undefined && window.scrollY !== pendingScrollY) cancelTimer()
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

  function present(item: NoteItem, brief: boolean, animate: boolean): Disclosure {
    item.button.setAttribute("aria-expanded", String(!brief))
    icon(item.button, brief ? "right" : "down", animate)
    return {
      element: item.entry,
      animate,
      body: item.body,
      line: item.line,
      display(open) {
        item.entry.toggleAttribute("data-brief", !open)
        if (!item.line || item.line.excerpt) hideBody(item.body, !open)
        if (item.line?.excerpt) item.line.excerpt.hidden = open
      }
    }
  }

  function paint(item: NoteItem, brief: boolean, animate = false) {
    resizeDisclosures([present(item, brief, animate)], !brief)
  }

  function select(item: NoteItem, brief: boolean, animate: boolean) {
    if (brief) state.brief.add(item.key)
    else state.brief.delete(item.key)
    return present(item, brief, animate)
  }

  function apply(item: NoteItem, brief: boolean, animate = false) {
    const selected = brief && !item.button.hidden
    resizeDisclosures([select(item, selected, animate)], !selected)
  }

  function toggleMonthView(visible: Set<HTMLElement>) {
    const brief = mode.getAttribute("aria-pressed") === "false"
    const transitions: Disclosure[] = []
    for (const item of items.values()) {
      if (item.button.hidden || state.brief.has(item.key) === brief) continue
      transitions.push(select(item, brief, visible.has(item.entry)))
    }
    resizeDisclosures(transitions, !brief)
    refresh()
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
    resizeDisclosures([{ element: panel, body: panel, animate, display: (open) => hideBody(panel, !open) }], !closed)
    refresh()
  }

  const observer = new ResizeObserver((changes) => {
    if (state.closed.has(month)) return
    const pending = new Map<NoteItem, boolean>()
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
  measureNoteLines(group)
  for (const item of items.values()) {
    if (!item.line) continue
    const { paragraph, excerpt } = item.line
    observer.observe(excerpt ?? paragraph)
  }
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

  mode.disabled = false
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
      transitionViews(panel, (visible) => maintain(readingAnchor(), () => toggleMonthView(visible)))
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
    group,
    open: () => collapse(false),
    dispose() {
      observer.disconnect()
      controller.abort()
    }
  }
}
