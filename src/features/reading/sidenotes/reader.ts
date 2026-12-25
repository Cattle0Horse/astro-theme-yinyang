import { installAnnotationOutline, type SidenoteOutline } from "../annotations/outline"
import { installReadingFeature } from "../../../core/runtime/feature-registry"
import { emitAppEvent, onAppEvent } from "../../../core/runtime/protocol"
import { createSidenoteRail } from "./rail"
import { createSidenoteDialog, type SidenoteReveal } from "./dialog"

export function enhanceSidenotes(article: HTMLElement) {
  if (article.hasAttribute("data-enhanced")) return
  const notes = [...article.querySelectorAll<HTMLDetailsElement>("details[data-sidenote]")]
  if (!notes.length) return
  const segments = [...article.querySelectorAll<HTMLElement>("[data-sidenote-refs]")]
  const wide = matchMedia("(min-width: 78rem)")
  const idsFor = (segment?: HTMLElement) => segment?.dataset.sidenoteRefs?.split(" ") ?? []
  const controls = segments.filter((segment) => !segment.closest("a, button, summary"))
  const mapped = new Set(controls.flatMap(idsFor))
  const rail = createSidenoteRail(article)
  const dialog = createSidenoteDialog(article, clearSelection)
  const searchableHidden = "onbeforematch" in article
  const usePopover = () => dialog.supported && !wide.matches
  article.dataset.enhanced = ""
  let selection = notes.flatMap((note) => (note.open && note.dataset.sidenote ? [note.dataset.sidenote] : []))
  let anchor = controls.find((control) => idsFor(control).some((id) => selection.includes(id)))
  // Preserve details already opened before async enhancement (e.g. #:~:text= match on slow loads).
  const revealedInline = new Set<HTMLDetailsElement>(notes.filter((note) => note.open))
  let hovered: HTMLElement | undefined
  let focused: HTMLElement | undefined
  const cards = "[data-sidenote-card], details[data-sidenote][open]"

  function outline(kind: SidenoteOutline["kind"], targets: HTMLElement[], source?: HTMLElement) {
    emitAppEvent(article, "sidenote:outline", { kind, targets, source }, { bubbles: true })
  }

  function locateOriginal(card: HTMLElement, focus: boolean) {
    const id = card.dataset.sidenoteCard ?? card.dataset.sidenote
    if (!id) return
    if (focus) controls.find((control) => idsFor(control).includes(id))?.focus({ preventScroll: true })
    outline(
      "text",
      segments.filter((segment) => idsFor(segment).includes(id)),
      card
    )
  }

  function clearSelection() {
    selection = []
    anchor = undefined
    highlight()
    outline("blocks", [])
  }

  function openNote(note: HTMLDetailsElement, source: HTMLElement | undefined) {
    revealedInline.delete(note)
    anchor = source
    selection = [note.dataset.sidenote ?? ""]
    if (searchableHidden && mapped.has(note.dataset.sidenote ?? "")) {
      note.setAttribute("hidden", "until-found")
      note.tabIndex = -1
    }
    dialog.open(note, source)
    highlight()
  }

  const highlight = () => {
    const active = new Set([...selection, ...idsFor(hovered), ...idsFor(focused)])
    for (const segment of segments) {
      segment.toggleAttribute(
        "data-selected",
        idsFor(segment).some((id) => active.has(id))
      )
    }
    rail.select(active)
    for (const control of controls) {
      const expanded = wide.matches || usePopover() ? control === anchor : idsFor(control).some((id) => selection.includes(id))
      control.setAttribute(wide.matches ? "aria-pressed" : "aria-expanded", String(expanded))
    }
  }

  const paint = () => {
    const wasOpen = dialog.showing
    dialog.close()
    rail.restore()
    for (const control of controls) {
      control.removeAttribute(wide.matches ? "aria-expanded" : "aria-pressed")
      if (usePopover()) {
        control.setAttribute("aria-haspopup", "dialog")
        control.setAttribute("aria-controls", dialog.id)
      } else {
        control.removeAttribute("aria-haspopup")
        control.removeAttribute("aria-controls")
      }
    }
    if (wide.matches) {
      revealedInline.clear()
      rail.show(notes, (id) => segments.find((segment) => idsFor(segment).includes(id)))
    } else {
      for (const note of notes) {
        const id = note.dataset.sidenote ?? ""
        if (usePopover() && revealedInline.has(note)) {
          note.hidden = false
          note.open = true
          note.tabIndex = 0
          continue
        }
        note.hidden = mapped.has(id) && (usePopover() || !selection.includes(id))
        if (note.hidden && usePopover() && searchableHidden) note.setAttribute("hidden", "until-found")
        if (mapped.has(id)) note.open = !note.hidden || note.getAttribute("hidden") === "until-found"
        note.tabIndex = note.open && !note.hidden ? 0 : -1
      }
    }
    if (usePopover() && !wasOpen && anchor) {
      const first = notes.find((note) => note.dataset.sidenote === idsFor(anchor)[0])
      if (first && !revealedInline.has(first)) openNote(first, anchor)
    }
    highlight()
  }

  const selectNotes = (source: HTMLElement) => {
    if (usePopover()) {
      if (dialog.showing && anchor === source) {
        dialog.dismiss()
        return
      }
      const note = notes.find((candidate) => candidate.dataset.sidenote === idsFor(source)[0])
      if (note) {
        outline("blocks", [])
        openNote(note, source)
      }
      return
    }
    const selected = !wide.matches && anchor === source && idsFor(source).every((id) => selection.includes(id))
    anchor = selected ? undefined : source
    selection = idsFor(anchor)
    if (wide.matches) {
      highlight()
      outline("blocks", rail.targets(selection))
      return
    }
    for (const note of notes) {
      const id = note.dataset.sidenote ?? ""
      note.hidden = !selection.includes(id)
      note.open = selection.includes(id)
    }
    highlight()
    outline(
      "blocks",
      notes.filter((note) => selection.includes(note.dataset.sidenote ?? ""))
    )
  }
  const revealNote = (event: Event) => {
    const note = event.target
    if (wide.matches || !(note instanceof HTMLDetailsElement) || !notes.includes(note) || !note.dataset.sidenote) return
    const id = note.dataset.sidenote
    if (usePopover()) {
      const request = (event as CustomEvent<SidenoteReveal>).detail
      dialog.prepareReveal(request, (source) => {
        if (!usePopover() || !note.isConnected) return false
        openNote(note, source ?? controls.find((control) => idsFor(control).includes(id)))
        return true
      })
      return
    }
    if (selection.includes(id)) return
    selection = [...selection, id]
    anchor = controls.find((control) => idsFor(control).includes(id))
    paint()
  }
  const suspendNote = (event: Event) => {
    if (event.target instanceof HTMLElement) dialog.suspend(event.target)
  }
  const controlFor = (target: EventTarget | null) => (target instanceof Element ? (target.closest<HTMLElement>("[data-sidenote-refs]") ?? undefined) : undefined)

  controls.forEach((control) => {
    control.tabIndex = 0
    control.setAttribute("role", "button")
  })
  for (const note of notes) note.setAttribute("aria-keyshortcuts", "Enter Space")
  const click = (event: MouseEvent) => {
    const target = event.target
    if (event.defaultPrevented || !(target instanceof Element) || getSelection()?.toString()) return
    if (target.closest("a, button, summary, input, select, textarea, label")) return
    const card = target.closest<HTMLElement>(cards)
    if (card) {
      locateOriginal(card, false)
      return
    }
    const segment = controlFor(target)
    if (segment) selectNotes(segment)
  }

  const toggle = (event: Event) => {
    const note = event.target
    if (wide.matches || !(note instanceof HTMLDetailsElement) || !note.hasAttribute("data-sidenote")) return
    if (usePopover()) {
      if (!note.open && revealedInline.delete(note)) {
        const id = note.dataset.sidenote ?? ""
        if (searchableHidden && mapped.has(id)) {
          note.setAttribute("hidden", "until-found")
          note.open = true
          note.tabIndex = -1
        }
        if (selection.includes(id)) {
          selection = selection.filter((item) => item !== id)
          if (anchor && !idsFor(anchor).some((item) => selection.includes(item))) anchor = undefined
          highlight()
        }
      }
      return
    }
    note.tabIndex = note.open ? 0 : -1
    if (selection.includes(note.dataset.sidenote ?? "") && !note.open) {
      selection = selection.filter((id) => id !== note.dataset.sidenote)
      if (anchor && !idsFor(anchor).some((id) => selection.includes(id))) anchor = undefined
      paint()
      outline("blocks", [])
    }
  }

  const revealSearchMatch = (event: Event) => {
    const note = event.target
    if (note instanceof HTMLDetailsElement && notes.includes(note)) {
      revealedInline.add(note)
      note.tabIndex = 0
    }
  }

  const key = (event: KeyboardEvent) => {
    if (event.defaultPrevented || (event.key !== "Enter" && event.key !== " ")) return
    const target = event.target
    if (target instanceof HTMLElement && target.matches(cards)) {
      event.preventDefault()
      locateOriginal(target, true)
      return
    }
    const control = controlFor(event.target)
    if (control && controls.includes(control)) {
      event.preventDefault()
      selectNotes(control)
    }
  }
  const track = (event: PointerEvent | FocusEvent) => {
    const control = controlFor(event.type.endsWith("out") ? event.relatedTarget : event.target)
    if (event.type.startsWith("focus")) focused = control
    else hovered = control
    highlight()
  }

  const readingPosition = window.scrollY
  const revealedAnchor = [...revealedInline][0]
  const revealedTop = revealedAnchor?.getBoundingClientRect().top
  paint()
  if (revealedAnchor && revealedTop !== undefined && !revealedAnchor.hidden) {
    // Keep a pre-revealed match (e.g. #:~:text=) anchored after hiding earlier collapsed disclosures.
    const delta = revealedAnchor.getBoundingClientRect().top - revealedTop
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" })
  } else if (window.scrollY !== readingPosition) {
    // Replacing the native disclosures can trigger scroll anchoring after Astro restores history.
    window.scrollTo({ top: readingPosition, behavior: "instant" })
  }
  const listeners = new AbortController()
  const { signal } = listeners
  wide.addEventListener("change", paint, { signal })
  window.addEventListener("resize", rail.schedule, { signal })
  article.addEventListener("load", rail.schedule, { capture: true, signal })
  article.addEventListener("keydown", key, { signal })
  article.addEventListener("click", click, { signal })
  article.addEventListener("toggle", toggle, { capture: true, signal })
  article.addEventListener("beforematch", revealSearchMatch, { signal })
  onAppEvent(article, "sidenote:reveal", (_detail, event) => revealNote(event), { signal })
  onAppEvent(article, "sidenote:suspend", suspendNote, { signal })
  document.addEventListener("astro:before-swap", dialog.close, { signal })
  window.addEventListener("hashchange", dialog.closeOnFragmentChange, { signal })
  for (const event of ["pointerover", "pointerout", "focusin", "focusout"] as const) article.addEventListener(event, track, { signal })
  return () => {
    listeners.abort()
    dialog.dispose()
    rail.dispose()
    for (const control of controls) {
      control.removeAttribute("tabindex")
      control.removeAttribute("role")
      control.removeAttribute("aria-pressed")
      control.removeAttribute("aria-expanded")
      control.removeAttribute("aria-haspopup")
      control.removeAttribute("aria-controls")
    }
    for (const note of notes) {
      note.hidden = false
      note.removeAttribute("tabindex")
      note.removeAttribute("aria-keyshortcuts")
    }
    delete article.dataset.enhanced
  }
}

export function installSidenotes() {
  installAnnotationOutline()
  installReadingFeature("[data-has-sidenotes]", enhanceSidenotes)
}
