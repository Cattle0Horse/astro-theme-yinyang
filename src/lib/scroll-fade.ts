import { installReadingFeature } from "./reading-features"

function mountScrollFades(main: HTMLElement) {
  const scrollers = [...main.querySelectorAll<HTMLElement>(".scroll-fade > :is(pre, .table-scroll, .katex-display, [data-toc-scroll])")]
  if (!scrollers.length) return

  const controller = new AbortController()
  const { signal } = controller
  const fades = new Map(scrollers.map((scroller) => [scroller, scroller.parentElement!]))
  let frame = 0

  function update(scroller: HTMLElement, fade: HTMLElement) {
    const vertical = scroller.hasAttribute("data-toc-scroll")
    const distance = vertical ? scroller.scrollHeight - scroller.clientHeight : scroller.scrollWidth - scroller.clientWidth
    const offset = vertical ? scroller.scrollTop : scroller.scrollLeft * (scroller.matches(":dir(rtl)") ? -1 : 1)
    // Layout and scroll offsets can round differently at the ends.
    const tolerance = Math.min(1, distance / 3)
    if (scroller.hasAttribute("data-table")) {
      scroller.tabIndex = distance > 0 ? 0 : -1
      if (distance > 0) scroller.setAttribute("role", "region")
      else scroller.removeAttribute("role")
    }
    fade.toggleAttribute("data-scroll-more-start", distance > 0 && offset > tolerance)
    fade.toggleAttribute("data-scroll-more-end", distance > 0 && distance - offset > tolerance)
  }

  function queueUpdate() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      fades.forEach((fade, scroller) => update(scroller, fade))
    })
  }

  const resize = new ResizeObserver(queueUpdate)
  const codeChanges = new MutationObserver(queueUpdate)
  for (const [scroller, fade] of fades) {
    update(scroller, fade)
    resize.observe(scroller)
    if (scroller.firstElementChild) resize.observe(scroller.firstElementChild)
    scroller.addEventListener("scroll", () => update(scroller, fade), { passive: true, signal })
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

installReadingFeature("#main", mountScrollFades)
