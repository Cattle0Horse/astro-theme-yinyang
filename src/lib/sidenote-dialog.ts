import { moveSidenoteContent } from "./sidenote-rail"

export interface SidenoteReveal {
  reference: HTMLElement
  position?: number
  open?: () => void
}

export function createSidenoteDialog(article: HTMLElement, onDismiss: () => void) {
  const dialog = document.createElement("dialog")
  dialog.dataset.sidenoteDialog = ""
  dialog.id = article.id + "-sidenote-dialog"
  const header = document.createElement("div")
  header.className = "sidenote-dialog-header"
  const title = document.createElement("h2")
  title.id = dialog.id + "-title"
  dialog.setAttribute("aria-labelledby", title.id)
  const dismiss = document.createElement("button")
  dismiss.type = "button"
  dismiss.textContent = "×"
  dismiss.setAttribute("aria-label", "关闭旁注")
  header.append(title, dismiss)
  const dialogBody = document.createElement("div")
  dialogBody.className = "sidenote-dialog-body"
  dialogBody.tabIndex = 0
  const dialogScroll = document.createElement("div")
  dialogScroll.className = "scroll-fade scroll-fade--block"
  dialogScroll.append(dialogBody)
  dialog.append(header, dialogScroll)
  article.append(dialog)
  let displayed: HTMLDetailsElement | undefined
  let opener: HTMLElement | undefined
  const suspended = new WeakMap<HTMLElement, { source: HTMLElement | undefined; position: number; bodyTop: number }>()

  let dismissal: Promise<unknown> | undefined

  function closeNote(restoreFocus: boolean) {
    if (!displayed) return
    dismissal = undefined
    dialog.close()
    dialog.removeAttribute("data-closing")
    displayed.append(...dialogBody.childNodes)
    displayed = undefined
    if (restoreFocus) {
      opener?.focus({ preventScroll: true })
      onDismiss()
    }
    opener = undefined
  }

  function dismissNote() {
    if (!displayed || dismissal) return
    dialog.setAttribute("data-closing", "")
    const motion = dialog.getAnimations().filter((animation) => animation instanceof CSSTransition && animation.transitionProperty === "opacity")
    if (!motion.length) {
      closeNote(true)
      return
    }
    const finished = Promise.allSettled(motion.map((animation) => animation.finished))
    dismissal = finished
    void finished.then(() => {
      if (dismissal === finished) closeNote(true)
    })
  }

  function open(note: HTMLDetailsElement, source: HTMLElement | undefined) {
    closeNote(false)
    displayed = note
    opener = source
    title.textContent = note.querySelector("summary")?.textContent?.trim() || "旁注"
    moveSidenoteContent(note, dialogBody)
    dialog.showModal()
    dialogBody.scrollTop = 0
    dialogBody.focus({ preventScroll: true })
  }

  function fragmentTarget(hash: string) {
    try {
      return document.getElementById(decodeURIComponent(hash.slice(1)))
    } catch {
      return null
    }
  }

  dismiss.addEventListener("click", dismissNote)
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault()
    dismissNote()
  })
  let outside = false
  dialog.addEventListener("pointerdown", (event) => {
    outside = event.target === dialog && isOutside(event)
  })
  dialog.addEventListener("pointercancel", () => {
    outside = false
  })
  dialog.addEventListener("click", (event) => {
    if (outside && event.target === dialog && isOutside(event)) {
      dismissNote()
    } else if (event.target instanceof Element && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      const link = event.target.closest<HTMLAnchorElement>("a[href]")
      if (link && !link.hasAttribute("download") && (!link.target || link.target === "_self")) {
        const url = new URL(link.href)
        const samePage = url.origin === location.origin && url.pathname === location.pathname && url.search === location.search
        if (!samePage || !dialog.contains(fragmentTarget(url.hash))) closeNote(true)
      }
    }
    outside = false
  })
  const closeOnFragmentChange = () => {
    if (dialog.open && !dialog.contains(fragmentTarget(location.hash))) closeNote(true)
  }

  function isOutside(event: MouseEvent) {
    const { left, top, right, bottom } = dialog.getBoundingClientRect()
    return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom
  }

  return {
    id: dialog.id,
    supported: typeof dialog.showModal === "function",
    get showing() {
      return Boolean(displayed)
    },
    open,
    close: closeNote,
    suspend(reference: HTMLElement) {
      if (!displayed || !dialog.contains(reference)) return
      suspended.set(reference, { source: opener, position: scrollY, bodyTop: dialogBody.scrollTop })
      closeNote(true)
    },
    prepareReveal(request: SidenoteReveal, show: (source: HTMLElement | undefined) => boolean) {
      const saved = suspended.get(request.reference)
      request.position = saved?.position
      request.open = () => {
        if (!show(saved?.source)) return
        dialogBody.scrollTop = saved?.bodyTop ?? 0
        const viewport = dialogBody.getBoundingClientRect()
        const reference = request.reference.getBoundingClientRect()
        if (reference.top < viewport.top || reference.bottom > viewport.bottom) dialogBody.scrollTop += reference.top - viewport.top - 16
        request.reference.focus({ preventScroll: true })
      }
    },
    closeOnFragmentChange,
    dispose() {
      closeNote(false)
      dialog.remove()
    }
  }
}
