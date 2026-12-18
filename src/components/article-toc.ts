import { mountReadingScrollIcon } from "./reading-scroll-icon"

function mountToc(mobile: HTMLElement, article: HTMLElement) {
  const controller = new AbortController()
  const { signal } = controller
  const scrollButton = mobile.querySelector<HTMLButtonElement>(".reading-scroll-button")
  const scrollIcon = scrollButton && mountReadingScrollIcon(scrollButton)
  let cancelProgrammaticScroll: (() => void) | undefined
  const scrollToPosition = (target: number) => {
    cancelProgrammaticScroll?.()
    const start = scrollY
    const distance = target - start
    if (Math.abs(distance) < 1) return
    const startedAt = performance.now()
    let frame = 0
    const stop = () => {
      cancelAnimationFrame(frame)
      cancelProgrammaticScroll = undefined
      for (const type of ["wheel", "touchmove", "pointerdown", "keydown"] as const) window.removeEventListener(type, stop, true)
    }
    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / Math.min(900, 280 + Math.sqrt(Math.abs(distance)) * 10))
      const eased = progress ** 3 * (10 + progress * (-15 + 6 * progress))
      window.scrollTo({ top: start + distance * eased, behavior: "instant" })
      if (progress < 1) frame = requestAnimationFrame(step)
      else stop()
    }
    cancelProgrammaticScroll = stop
    for (const type of ["wheel", "touchmove", "pointerdown", "keydown"] as const) window.addEventListener(type, stop, { capture: true, passive: type !== "keydown" })
    frame = requestAnimationFrame(step)
  }
  scrollButton?.addEventListener(
    "click",
    () => {
      const root = document.documentElement
      scrollToPosition(scrollY <= 2 ? root.scrollHeight - root.clientHeight : 0)
    },
    { signal }
  )
  let frame = 0
  const wide = matchMedia("(min-width: 84rem)")
  const sidebar = mobile.closest(".article")?.querySelector<HTMLElement>(".toc-desktop")
  const scroller = sidebar?.querySelector<HTMLElement>("[data-toc-scroll]") ?? null
  const links = [...(scroller?.querySelectorAll<HTMLAnchorElement>("a[href^='#']") ?? [])]
  const indicator = scroller?.querySelector<HTMLElement>(".toc-indicator")
  let revealedHeading = ""
  let pointerOverList = false
  let activeIndex = -1
  let firstVisible = -1
  let lastVisible = -1
  let indicatorTransform = ""
  const headingsByPosition = links.flatMap((link) => {
    let id: string
    try {
      id = decodeURIComponent(link.hash.slice(1))
    } catch {
      return []
    }
    const element = document.getElementById(id)
    return element && article.contains(element) ? [{ element, slug: link.hash, link }] : []
  })
  const refreshHeading = () => {
    frame = 0
    if (!headingsByPosition.length) return

    function boundary(edge: number, includeEdge: boolean) {
      let low = 0
      let high = headingsByPosition.length
      while (low < high) {
        const middle = (low + high) >>> 1
        const top = headingsByPosition[middle].element.getBoundingClientRect().top
        if (top < edge || (includeEdge && top === edge)) low = middle + 1
        else high = middle
      }
      return low
    }

    const root = document.documentElement
    const readingY = scrollY
    const maxScroll = Math.max(1, root.scrollHeight - root.clientHeight)
    scrollButton?.style.setProperty("--scroll-progress", String(Math.min(1, Math.max(0, readingY / maxScroll))))
    scrollButton?.setAttribute("aria-label", readingY <= 2 ? "滚动到底部" : "回到顶部")
    scrollIcon?.show(readingY <= 2)
    const atBottom = readingY + root.clientHeight >= root.scrollHeight - 2
    const index = atBottom ? headingsByPosition.length - 1 : Math.max(0, boundary(66, true) - 1)
    const active = headingsByPosition[index].slug
    const last = wide.matches ? boundary(innerHeight, false) - 1 : -1
    const first = last >= 0 ? Math.max(0, boundary(0, true) - 1) : -1
    const start = headingsByPosition[first]?.link.parentElement
    const end = headingsByPosition[last]?.link.parentElement
    let transform = ""
    let revealAt: number | undefined
    if (indicator && scroller && start && end) {
      const bounds = scroller.getBoundingClientRect()
      const top = start.getBoundingClientRect().top
      const bottom = end.getBoundingClientRect().bottom
      const scrollTop = scroller.scrollTop
      transform = `translateY(${top - bounds.top + scrollTop}px) scaleY(${bottom - top})`
      if (revealedHeading !== active && !pointerOverList && !root.hasAttribute("data-reading-scroll")) {
        const item = headingsByPosition[index].link.parentElement?.getBoundingClientRect()
        if (item && (item.top < bounds.top || item.bottom > bounds.bottom)) revealAt = scrollTop + item.top - bounds.top - 8
        revealedHeading = active
      }
    }
    if (index !== activeIndex) {
      headingsByPosition[activeIndex]?.link.removeAttribute("aria-current")
      headingsByPosition[index].link.setAttribute("aria-current", "location")

      activeIndex = index
    }
    if (first !== firstVisible || last !== lastVisible) {
      for (let i = Math.max(0, firstVisible); i <= lastVisible; i++) {
        if (i < first || i > last) headingsByPosition[i].link.removeAttribute("data-toc-visible")
      }
      for (let i = Math.max(0, first); i <= last; i++) {
        if (i < firstVisible || i > lastVisible) headingsByPosition[i].link.setAttribute("data-toc-visible", "")
      }
      firstVisible = first
      lastVisible = last
    }
    indicator?.toggleAttribute("data-toc-active", Boolean(transform))
    if (indicator && indicatorTransform !== transform) {
      indicator.style.transform = transform
      indicatorTransform = transform
    }
    if (scroller && revealAt !== undefined) scroller.scrollTop = revealAt
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(refreshHeading)
  }
  const onWide = () => {
    schedule()
  }
  if (headingsByPosition.length) {
    scroller?.addEventListener(
      "pointerenter",
      (event) => {
        pointerOverList = event.pointerType !== "touch"
      },
      { signal }
    )
    scroller?.addEventListener(
      "pointerleave",
      () => {
        pointerOverList = false
        schedule()
      },
      { signal }
    )
    wide.addEventListener("change", onWide, { signal })
    refreshHeading()
    window.addEventListener("scroll", schedule, { passive: true, signal })
    window.addEventListener("resize", schedule, { signal })
    document.addEventListener("yinyang:reading-scroll-end", schedule, { signal })
  }
  return () => {
    controller.abort()
    cancelProgrammaticScroll?.()
    scrollIcon?.dispose()
    indicator?.removeAttribute("data-toc-active")
    if (frame) cancelAnimationFrame(frame)
  }
}

let cleanupToc: (() => void) | undefined

function initializeToc() {
  const mobile = document.querySelector<HTMLElement>("[data-toc-for]")
  const scope = mobile?.dataset.tocFor
  const article = scope && document.getElementById(scope)
  if (mobile && article) cleanupToc = mountToc(mobile, article)
}

document.addEventListener("astro:before-swap", () => {
  cleanupToc?.()
  cleanupToc = undefined
})
document.addEventListener("astro:after-swap", initializeToc)
initializeToc()
