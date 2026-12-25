export function moveSidenoteContent(note: HTMLDetailsElement, destination: HTMLElement) {
  const nodes = [...note.childNodes].filter((node) => !(node instanceof HTMLElement && node.tagName === "SUMMARY"))
  destination.append(...nodes)
}

export function createSidenoteRail(article: HTMLElement) {
  const panel = document.createElement("aside")
  panel.dataset.sidenotePanel = ""
  panel.setAttribute("aria-label", "旁注")
  panel.hidden = true
  article.append(panel)
  const cards = new Map<string, { section: HTMLElement; body: HTMLElement; note: HTMLDetailsElement; source: HTMLElement | undefined }>()
  let frame = 0
  let room = 0
  const observer = new ResizeObserver(schedule)

  function layout() {
    frame = 0
    if (panel.hidden) return
    const origin = article.getBoundingClientRect().top
    let end = 0
    for (const { section, source } of cards.values()) {
      const reference = source?.getClientRects()[0]
      const top = Math.max(end, reference ? reference.top - origin : 0)
      section.style.top = top + "px"
      end = top + section.offsetHeight + 12
    }
    const height = Math.max(0, Math.ceil(end - 12))
    panel.style.height = height + "px"
    const nextRoom = Math.max(0, height - article.clientHeight + room)
    if (nextRoom !== room) {
      room = nextRoom
      article.style.paddingBottom = room + "px"
    }
  }

  function schedule() {
    if (!panel.hidden && !frame) frame = requestAnimationFrame(layout)
  }

  function restore() {
    observer.disconnect()
    cancelAnimationFrame(frame)
    frame = 0
    for (const { note, body } of cards.values()) note.append(...body.childNodes)
    cards.clear()
    panel.replaceChildren()
    panel.hidden = true
    article.style.removeProperty("padding-bottom")
    room = 0
  }

  return {
    restore,
    schedule,
    show(notes: HTMLDetailsElement[], sourceFor: (id: string) => HTMLElement | undefined) {
      for (const note of notes) {
        const id = note.dataset.sidenote ?? ""
        const section = document.createElement("section")
        section.dataset.sidenoteCard = id
        section.tabIndex = 0
        section.setAttribute("aria-label", "旁注 " + id)
        section.setAttribute("aria-keyshortcuts", "Enter Space")
        const body = document.createElement("div")
        moveSidenoteContent(note, body)
        section.append(body)
        panel.append(section)
        cards.set(id, { section, body, note, source: sourceFor(id) })
        observer.observe(section)
        note.hidden = true
      }
      panel.hidden = false
      observer.observe(article)
      layout()
    },
    select(active: ReadonlySet<string>) {
      for (const [id, { section }] of cards) section.toggleAttribute("data-selected", active.has(id))
    },
    targets(ids: string[]) {
      return ids.flatMap((id) => cards.get(id)?.section ?? [])
    },
    dispose() {
      restore()
      panel.remove()
    }
  }
}
