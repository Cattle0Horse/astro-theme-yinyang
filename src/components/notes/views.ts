import { createScope, type LifecycleScope } from "../../lib/client/runtime/scope"
import { batch, computed, signal } from "../../lib/client/runtime/signals"
import type { ViewState } from "./place"
import { measureNoteLines } from "./month-layout"
import { resizeDisclosures, transitionViews, type Disclosure } from "./motion"
import { prepareItem, type NoteItem } from "./preview"
import { createViewIcons } from "./view-icons"

function hideBody(body: HTMLElement, hide: boolean) {
  if (hide) body.setAttribute("hidden", "onbeforematch" in body ? "until-found" : "")
  else body.removeAttribute("hidden")
}

// Preview is transient. Crossing from the button into the body keeps it open.
function hoverPreview(panel: HTMLElement, items: Map<HTMLElement, NoteItem>, state: ViewState, paint: (item: NoteItem, brief: boolean, animate: boolean) => void, scope: LifecycleScope) {
  let cancelTimer: (() => void) | undefined
  let active: NoteItem | undefined
  let returning: NoteItem | undefined
  let pendingScrollY: number | undefined

  const clearPending = () => {
    cancelTimer?.()
    cancelTimer = undefined
    pendingScrollY = undefined
  }

  function dismiss(animate = false, keep?: NoteItem) {
    clearPending()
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
    clearPending()
    cancelTimer = scope.timeout(() => {
      if (active && !active.entry.matches(":hover") && !active.body.contains(document.activeElement)) dismiss(true)
    }, 130)
  }

  scope.on(panel, "pointerover", (event) => {
    if (event.pointerType !== "mouse" || event.buttons || !(event.target instanceof Element)) return
    const entry = event.target.closest<HTMLElement>(".note-entry")
    const item = entry && items.get(entry)
    if (!item) return
    if (item === active) {
      clearPending()
      return
    }
    if (item === returning && !item.entry.hasAttribute("data-brief") && state.brief.has(item.key)) {
      clearPending()
      returning = undefined
      active = item
      item.entry.dataset.peeking = ""
      paint(item, false, true)
      return
    }
    if (!event.target.closest(".entry-toggle") || !state.brief.has(item.key)) return
    dismiss()
    pendingScrollY = window.scrollY
    cancelTimer = scope.timeout(() => {
      pendingScrollY = undefined
      if (!item.button.matches(":hover") || !state.brief.has(item.key)) return
      returning = undefined
      active = item
      item.entry.dataset.peeking = ""
      paint(item, false, true)
    }, 180)
  })
  scope.on(panel, "pointerout", (event) => {
    const next = event.relatedTarget
    if (active) {
      if (!(next instanceof Node) || !active.entry.contains(next)) queueClose()
    } else if (event.target instanceof Element && event.target.closest(".entry-toggle")) clearPending()
  })
  scope.on(panel, "focusout", () => {
    if (active) queueClose()
  })
  scope.on(document, "keydown", (event) => {
    if (event.key !== "Escape" || !active) return
    event.preventDefault()
    if (active.body.contains(document.activeElement)) active.button.focus({ preventScroll: true })
    dismiss(true)
  })
  scope.on(
    window,
    "scroll",
    () => {
      if (!active && pendingScrollY !== undefined && window.scrollY !== pendingScrollY) clearPending()
    },
    { passive: true }
  )
  return dismiss
}

export function mountNoteMonth(
  group: HTMLElement,
  state: ViewState,
  maintain: (anchor: HTMLElement, update: () => void) => void,
  locate: (day: HTMLElement) => void,
  readingAnchor: () => HTMLElement
) {
  const scope = createScope()
  const month = group.dataset.month!
  const dock = group.querySelector<HTMLElement>(".month-dock")!
  const disclosure = group.querySelector<HTMLButtonElement>(".one-month")!
  const panel = group.querySelector<HTMLElement>(".month-entries")!
  const mode = group.querySelector<HTMLButtonElement>(".month-view")!
  const items = new Map([...group.querySelectorAll<HTMLElement>(".note-entry")].map((entry) => [entry, prepareItem(entry)]))
  const icon = createViewIcons(scope.signal)
  const dismiss = hoverPreview(panel, items, state, paint, scope)

  const monthClosed = signal(state.closed.has(month))
  const entriesVersion = signal(0)
  const monthSummary = computed(() => {
    void entriesVersion.value
    let available = 0
    let count = 0
    for (const item of items.values()) {
      if (item.button.hidden) continue
      available++
      if (state.brief.has(item.key)) count++
    }
    const pressed: "false" | "true" | "mixed" = count === 0 ? "false" : count === available ? "true" : "mixed"
    return { available, pressed, hidden: available === 0 || monthClosed.value }
  })

  function notifyEntries() {
    entriesVersion.value++
  }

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
    notifyEntries()
  }

  function toggleMonthView(visible: Set<HTMLElement>) {
    const brief = monthSummary.value.pressed === "false"
    const transitions: Disclosure[] = []
    batch(() => {
      for (const item of items.values()) {
        if (item.button.hidden || state.brief.has(item.key) === brief) continue
        transitions.push(select(item, brief, visible.has(item.entry)))
      }
      notifyEntries()
    })
    resizeDisclosures(transitions, !brief)
  }

  function collapse(closed: boolean, animate = false) {
    if (closed) state.closed.add(month)
    else state.closed.delete(month)
    group.toggleAttribute("data-closed", closed)
    disclosure.setAttribute("aria-expanded", String(!closed))
    resizeDisclosures([{ element: panel, body: panel, animate, display: (open) => hideBody(panel, !open) }], !closed)
    monthClosed.value = closed
  }

  const observer = scope.trackObserver(
    new ResizeObserver((changes) => {
      if (monthClosed.value) return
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
      const all = monthSummary.value.pressed === "true"
      batch(() => {
        for (const [item, wraps] of pending) {
          item.button.hidden = !wraps
          apply(item, all || state.brief.has(item.key))
        }
      })
    })
  )

  measureNoteLines(group)
  for (const item of items.values()) {
    if (!item.line) continue
    const { paragraph, excerpt } = item.line
    observer.observe(excerpt ?? paragraph)
  }
  batch(() => {
    for (const item of items.values()) if (state.brief.has(item.key)) apply(item, true)
    notifyEntries()
  })

  // Declarative sync from computed summary -> month toggle button & morph icon.
  scope.effect(() => {
    const { pressed, hidden } = monthSummary.value
    const animate = !mode.hidden
    mode.hidden = hidden
    if (mode.getAttribute("aria-pressed") !== pressed) {
      mode.setAttribute("aria-pressed", pressed)
      icon(mode, pressed === "false" ? "list" : pressed === "true" ? "text" : "mixed", animate && !mode.hidden)
    }
  })

  scope.on(panel, "click", (event) => {
    if (!(event.target instanceof Element)) return
    const toggle = event.target.closest<HTMLButtonElement>(".entry-toggle")
    if (toggle) {
      const item = items.get(toggle.closest<HTMLElement>(".note-entry")!)!
      dismiss(false, item)
      maintain(item.entry, () => apply(item, !state.brief.has(item.key), true))
      return
    }
    const mark = event.target.closest(".day-mark")
    if (mark) locate(mark.closest<HTMLElement>(".journal-day")!)
  })

  mode.disabled = false
  disclosure.disabled = false
  collapse(state.closed.has(month))
  scope.on(disclosure, "click", () => {
    dismiss()
    maintain(dock, () => collapse(!monthClosed.value, true))
  })
  scope.on(mode, "click", () => {
    dismiss()
    transitionViews(panel, (visible) => maintain(readingAnchor(), () => toggleMonthView(visible)))
  })
  scope.on(panel, "beforematch", (event) => {
    if (event.target instanceof Element) {
      const entry = event.target.closest<HTMLElement>(".note-entry")
      if (entry) apply(items.get(entry)!, false)
    }
    collapse(false)
  })
  for (const button of group.querySelectorAll<HTMLButtonElement>(".day-mark")) {
    button.disabled = false
  }
  return {
    group,
    open: () => collapse(false),
    dispose: scope.dispose
  }
}
