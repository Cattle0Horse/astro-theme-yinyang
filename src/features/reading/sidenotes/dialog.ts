import type { SidenoteRevealDetail } from "../../../core/runtime/protocol"
import { moveSidenoteContent } from "./rail"

export type SidenoteReveal = SidenoteRevealDetail

type Placement = "below" | "above" | "floating"

const GAP = 8
const EDGE_MARGIN = 12
const ARROW_INSET = 14
const MAX_HEIGHT_RATIO = 0.38
const MAX_HEIGHT_PX = 272
const MIN_HEIGHT_PX = 72
const FLIP_MIN_SPACE = 120
const FLIP_HYSTERESIS = 24
const INTERACTIVE_SELECTOR = "a, button, summary, input, select, textarea, label, [role='button']"

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max))
}

function visibleClientRects(element: HTMLElement): DOMRect[] {
  const rects = [...element.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0)
  return rects.length ? rects : [element.getBoundingClientRect()]
}

function measureStickyHeaderBottom() {
  const header = document.querySelector(".site-header")
  if (!header) return 0
  const position = getComputedStyle(header).position
  if (position !== "sticky" && position !== "fixed") return 0
  return Math.max(0, header.getBoundingClientRect().bottom)
}

export function createSidenoteDialog(article: HTMLElement, onDismiss: () => void) {
  const dialog = document.createElement("dialog")
  dialog.dataset.sidenoteDialog = ""
  dialog.setAttribute("popover", "manual")
  dialog.id = article.id + "-sidenote-dialog"
  const card = document.createElement("div")
  card.className = "sidenote-dialog-card"
  const dialogScroll = document.createElement("div")
  dialogScroll.className = "scroll-fade scroll-fade--block"
  const dialogBody = document.createElement("div")
  dialogBody.className = "sidenote-dialog-body"
  dialogBody.tabIndex = 0
  const content = document.createElement("div")
  content.className = "sidenote-dialog-content"
  dialogBody.append(content)
  dialogScroll.append(dialogBody)
  card.append(dialogScroll)
  dialog.append(card)
  article.append(dialog)

  let displayed: HTMLDetailsElement | undefined
  let opener: HTMLElement | undefined
  let placement: Placement | undefined
  let dismissal: Promise<unknown> | undefined
  let activeListeners: AbortController | undefined
  let positionFrame = 0
  let stickyBottom = 0
  let outsideStart = false
  let lastOutsideInteractive = false
  const suspended = new WeakMap<HTMLElement, { source: HTMLElement | undefined; position: number; bodyTop: number }>()
  const contentObserver = new ResizeObserver(schedulePosition)

  function isOwnTrigger(target: EventTarget | null) {
    return target instanceof Element && article.contains(target) && Boolean(target.closest("[data-sidenote-refs]"))
  }

  function applyLayout(nextPlacement: Placement, left: number, top: number, maxHeight: number, arrowX: number) {
    placement = nextPlacement
    dialog.dataset.placement = nextPlacement
    dialog.style.setProperty("--sidenote-left", left + "px")
    dialog.style.setProperty("--sidenote-top", top + "px")
    dialog.style.setProperty("--sidenote-max-height", maxHeight + "px")
    dialog.style.setProperty("--sidenote-arrow", arrowX + "px")
  }

  function stopTracking() {
    activeListeners?.abort()
    activeListeners = undefined
    contentObserver.disconnect()
    cancelAnimationFrame(positionFrame)
    positionFrame = 0
    outsideStart = false
    lastOutsideInteractive = false
  }

  function closeNote(restoreFocus: boolean, notifyDismiss = restoreFocus) {
    if (!displayed) return
    dismissal = undefined
    stopTracking()
    const previousOpener = opener
    const note = displayed
    displayed = undefined
    opener = undefined
    placement = undefined
    if (dialog.matches(":popover-open")) dialog.hidePopover()
    dialog.removeAttribute("data-closing")
    delete dialog.dataset.placement
    dialog.style.removeProperty("--sidenote-left")
    dialog.style.removeProperty("--sidenote-top")
    dialog.style.removeProperty("--sidenote-max-height")
    dialog.style.removeProperty("--sidenote-arrow")
    note.append(...content.childNodes)
    if (restoreFocus) previousOpener?.focus({ preventScroll: true })
    if (notifyDismiss) onDismiss()
  }

  function dismissNote(restoreFocus = true) {
    if (!displayed || dismissal) return
    stopTracking()
    dialog.setAttribute("data-closing", "")
    const motion = dialog.getAnimations().filter((animation) => animation instanceof CSSTransition && animation.transitionProperty === "opacity")
    if (!motion.length) {
      closeNote(restoreFocus, true)
      return
    }
    const finished = Promise.allSettled(motion.map((animation) => animation.finished))
    dismissal = finished
    void finished.then(() => {
      if (dismissal === finished) closeNote(restoreFocus, true)
    })
  }

  function updatePosition() {
    positionFrame = 0
    if (!displayed || dismissal || !dialog.matches(":popover-open")) return

    // Read layout metrics before mutating styles.
    const viewport = window.visualViewport
    const vpTop = viewport?.offsetTop ?? 0
    const vpLeft = viewport?.offsetLeft ?? 0
    const vpWidth = viewport?.width ?? document.documentElement.clientWidth
    const vpHeight = viewport?.height ?? window.innerHeight
    const safeTop = Math.max(vpTop + EDGE_MARGIN, stickyBottom + EDGE_MARGIN)
    const safeBottom = vpTop + vpHeight - EDGE_MARGIN
    const heightCap = Math.max(MIN_HEIGHT_PX, Math.min(vpHeight * MAX_HEIGHT_RATIO, MAX_HEIGHT_PX))
    const cardWidth = dialog.offsetWidth
    const borderHeight = Math.max(0, card.offsetHeight - card.clientHeight) || 2
    const naturalHeight = dialogBody.scrollHeight + borderHeight

    if (!opener) {
      const maxHeight = Math.min(heightCap, Math.max(MIN_HEIGHT_PX, Math.floor(safeBottom - safeTop)))
      const renderedHeight = Math.min(naturalHeight, maxHeight)
      const left = Math.round(vpLeft + Math.max(EDGE_MARGIN, (vpWidth - cardWidth) / 2))
      const top = Math.round(clamp(safeTop + (safeBottom - safeTop - renderedHeight) * 0.35, safeTop, safeBottom - renderedHeight))
      applyLayout("floating", left, top, maxHeight, Math.round(cardWidth / 2))
      return
    }

    if (!opener.isConnected) {
      dismissNote(false)
      return
    }

    const rects = visibleClientRects(opener)
    const firstRect = rects[0]
    const lastRect = rects[rects.length - 1]
    if (lastRect.bottom <= stickyBottom + 2 || firstRect.top >= vpTop + vpHeight - 2) {
      dismissNote(false)
      return
    }

    const spaceBelow = safeBottom - lastRect.bottom - GAP
    const spaceAbove = firstRect.top - safeTop - GAP
    const desiredHeight = Math.min(naturalHeight, heightCap)

    let nextPlacement = placement
    if (nextPlacement !== "below" && nextPlacement !== "above") {
      nextPlacement = spaceBelow >= desiredHeight || spaceBelow >= spaceAbove ? "below" : "above"
    } else {
      const currentSpace = nextPlacement === "below" ? spaceBelow : spaceAbove
      const otherSpace = nextPlacement === "below" ? spaceAbove : spaceBelow
      if (currentSpace < Math.min(desiredHeight, FLIP_MIN_SPACE) && otherSpace > currentSpace + FLIP_HYSTERESIS) {
        nextPlacement = nextPlacement === "below" ? "above" : "below"
      }
    }

    const chosenSpace = nextPlacement === "below" ? spaceBelow : spaceAbove
    const maxHeight = Math.max(MIN_HEIGHT_PX, Math.min(heightCap, Math.floor(chosenSpace)))
    const renderedHeight = Math.min(naturalHeight, maxHeight)
    const anchorLine = nextPlacement === "below" ? lastRect : firstRect
    const anchorCenterX = anchorLine.left + anchorLine.width / 2
    const minLeft = vpLeft + EDGE_MARGIN
    const maxLeft = Math.max(minLeft, vpLeft + vpWidth - cardWidth - EDGE_MARGIN)
    const left = Math.round(clamp(anchorCenterX - cardWidth / 2, minLeft, maxLeft))
    const rawTop = nextPlacement === "below" ? lastRect.bottom + GAP : firstRect.top - GAP - renderedHeight
    const top = Math.round(clamp(rawTop, safeTop, safeBottom - renderedHeight))
    const arrowX = Math.round(clamp(anchorCenterX - left, ARROW_INSET, cardWidth - ARROW_INSET))

    applyLayout(nextPlacement, left, top, maxHeight, arrowX)
  }

  function schedulePosition() {
    if (!displayed || dismissal || positionFrame) return
    positionFrame = requestAnimationFrame(updatePosition)
  }

  function handleResize() {
    stickyBottom = measureStickyHeaderBottom()
    schedulePosition()
  }

  function startTracking() {
    stopTracking()
    const controller = new AbortController()
    const { signal } = controller
    activeListeners = controller

    window.addEventListener("scroll", schedulePosition, { passive: true, signal })
    window.addEventListener("resize", handleResize, { passive: true, signal })
    window.visualViewport?.addEventListener("scroll", schedulePosition, { passive: true, signal })
    window.visualViewport?.addEventListener("resize", handleResize, { passive: true, signal })
    document.fonts.addEventListener("loadingdone", schedulePosition, { signal })
    contentObserver.observe(content)

    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return
        event.preventDefault()
        dismissNote(true)
      },
      { signal }
    )
    document.addEventListener(
      "pointerdown",
      (event) => {
        const target = event.target
        outsideStart = !(target instanceof Node && dialog.contains(target)) && !isOwnTrigger(target)
        lastOutsideInteractive = target instanceof Element && Boolean(target.closest(INTERACTIVE_SELECTOR))
      },
      { signal }
    )
    document.addEventListener(
      "pointercancel",
      () => {
        outsideStart = false
        lastOutsideInteractive = false
      },
      { signal }
    )
    document.addEventListener(
      "click",
      (event) => {
        const target = event.target
        if (outsideStart && !(target instanceof Node && dialog.contains(target)) && !isOwnTrigger(target) && !getSelection()?.toString()) {
          const isInteractive = lastOutsideInteractive || (target instanceof Element && Boolean(target.closest(INTERACTIVE_SELECTOR)))
          dismissNote(!isInteractive)
        } else if (target instanceof Element && dialog.contains(target) && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
          const link = target.closest<HTMLAnchorElement>("a[href]")
          if (link && !link.hasAttribute("download") && (!link.target || link.target === "_self")) {
            const url = new URL(link.href)
            const samePage = url.origin === location.origin && url.pathname === location.pathname && url.search === location.search
            if (!samePage || !dialog.contains(fragmentTarget(url.hash))) closeNote(true, true)
          }
        }
        outsideStart = false
        lastOutsideInteractive = false
      },
      { signal }
    )
  }

  function open(note: HTMLDetailsElement, source: HTMLElement | undefined) {
    closeNote(false, false)
    displayed = note
    opener = source
    placement = undefined
    stickyBottom = measureStickyHeaderBottom()
    dialog.setAttribute("aria-label", note.querySelector("summary")?.textContent?.trim() || "旁注")
    moveSidenoteContent(note, content)
    dialog.showPopover()
    updatePosition()
    dialogBody.scrollTop = 0
    dialogBody.focus({ preventScroll: true })
    startTracking()
  }

  function fragmentTarget(hash: string) {
    try {
      return document.getElementById(decodeURIComponent(hash.slice(1)))
    } catch {
      return null
    }
  }

  const closeOnFragmentChange = () => {
    if (displayed && !dialog.contains(fragmentTarget(location.hash))) closeNote(true, true)
  }

  return {
    id: dialog.id,
    supported: typeof dialog.showPopover === "function",
    get showing() {
      return Boolean(displayed)
    },
    open,
    dismiss() {
      dismissNote(true)
    },
    close: () => closeNote(false, false),
    suspend(reference: HTMLElement) {
      if (!displayed || !dialog.contains(reference)) return
      suspended.set(reference, { source: opener, position: scrollY, bodyTop: dialogBody.scrollTop })
      closeNote(true, true)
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
      closeNote(false, false)
      dialog.remove()
    }
  }
}
