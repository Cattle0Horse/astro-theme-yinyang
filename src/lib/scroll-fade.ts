import { installReadingFeature } from "./reading-features"

// Sub-pixel rounding can leave scrollHeight/scrollWidth 1px above clientHeight/clientWidth.
const SCROLL_TOLERANCE_PX = 1

function mountScrollFades(main: HTMLElement) {
  const scrollers = [...main.querySelectorAll<HTMLElement>(".scroll-fade > :is(pre, .table-scroll, .katex-display, [data-toc-scroll], .sidenote-dialog-body)")]
  if (!scrollers.length) return

  const controller = new AbortController()
  const { signal } = controller
  const measurements: (() => void)[] = []
  let frame = 0

  function queueUpdate() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      for (const measure of measurements) measure()
    })
  }

  const resize = new ResizeObserver(queueUpdate)
  const codeChanges = new MutationObserver(queueUpdate)
  for (const scroller of scrollers) {
    const fade = scroller.parentElement!
    const vertical = fade.classList.contains("scroll-fade--block")
    const table = scroller.hasAttribute("data-table")
    const lastTocItem = scroller.hasAttribute("data-toc-scroll") ? [...scroller.querySelectorAll<HTMLElement>(":scope > li[data-depth]")].at(-1) : undefined
    let distance = 0
    let rtl = false

    function updatePosition() {
      const scrollable = distance > SCROLL_TOLERANCE_PX
      const offset = vertical ? scroller.scrollTop : scroller.scrollLeft * (rtl ? -1 : 1)
      if (table && scrollable) scroller.style.setProperty("--table-left", (rtl ? distance - offset : offset) + "px")
      fade.toggleAttribute("data-scroll-more-start", scrollable && offset > SCROLL_TOLERANCE_PX)
      fade.toggleAttribute("data-scroll-more-end", scrollable && distance - offset > SCROLL_TOLERANCE_PX)
    }

    function measure() {
      const size = vertical ? scroller.clientHeight : scroller.clientWidth
      const contentSize = !vertical ? scroller.scrollWidth : lastTocItem ? lastTocItem.offsetTop + lastTocItem.offsetHeight : scroller.scrollHeight
      distance = Math.max(0, contentSize - size)
      rtl = !vertical && scroller.matches(":dir(rtl)")
      if (table) {
        const scrollable = distance > SCROLL_TOLERANCE_PX
        scroller.style.setProperty("--table-width", size + "px")
        scroller.tabIndex = scrollable ? 0 : -1
        if (scrollable) scroller.setAttribute("role", "region")
        else scroller.removeAttribute("role")
      }
      updatePosition()
    }

    measurements.push(measure)
    measure()
    resize.observe(scroller)
    if (scroller.firstElementChild) resize.observe(scroller.firstElementChild)
    scroller.addEventListener("scroll", updatePosition, { passive: true, signal })
    if (scroller.tagName === "PRE") {
      codeChanges.observe(scroller, { attributes: true, attributeFilter: ["data-wrap", "data-line-numbers"] })
      // Line numbers animate their width and can change the horizontal extent without resizing the block.
      scroller.addEventListener("transitionend", queueUpdate, { signal })
    }
  }
  document.fonts.addEventListener("loadingdone", queueUpdate, { signal })
  return () => {
    controller.abort()
    resize.disconnect()
    codeChanges.disconnect()
    cancelAnimationFrame(frame)
  }
}

installReadingFeature("#main:not(:has(.note-stream)), .note-month", mountScrollFades)
