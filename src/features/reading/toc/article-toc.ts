import { onAppEvent } from "../../../core/runtime/protocol"

const WIDE_TOC_QUERY = "(min-width: 84rem)"
// Matches the reading anchor offset below the top edge of the viewport.
const READING_LINE_PX = 66
// Sub-pixel scroll rounding tolerance when checking if the viewport reached the bottom.
const BOTTOM_TOLERANCE_PX = 2
const REVEAL_PADDING_PX = 8

interface TocHeading {
  element: HTMLElement
  link: HTMLAnchorElement
  item: HTMLElement
}

interface VisibleRange {
  first: number
  last: number
}

interface IndicatorLayout {
  transform: string
  height: string
  revealAt: number | undefined
}

interface ItemOffsets {
  tops: number[]
  bottoms: number[]
  scrollerHeight: number
}

interface TocMetrics {
  headingTops: number[]
  maxScroll: number
  viewportHeight: number
  items: ItemOffsets | undefined
}

function collectHeadings(scroller: HTMLElement, article: HTMLElement): TocHeading[] {
  const links = [...scroller.querySelectorAll<HTMLAnchorElement>("a[href^='#']")]
  return links.flatMap((link) => {
    const item = link.parentElement
    if (!item) return []
    let id: string
    try {
      id = decodeURIComponent(link.hash.slice(1))
    } catch {
      return []
    }
    const element = document.getElementById(id)
    return element && article.contains(element) ? [{ element, link, item }] : []
  })
}

function currentZoom(element: HTMLElement): number {
  const zoom = (element as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom
  return typeof zoom === "number" && zoom > 0 ? zoom : 1
}

function layoutTop(element: HTMLElement): number {
  let top = 0
  let current: HTMLElement | null = element
  while (current) {
    top += current.offsetTop
    const parent: HTMLElement | null = current.offsetParent instanceof HTMLElement ? current.offsetParent : null
    if (parent) top += parent.clientTop
    current = parent
  }
  return top
}

function measureMetrics(scroller: HTMLElement, headings: TocHeading[], measureItems: boolean): TocMetrics {
  const root = document.documentElement
  const viewportHeight = root.clientHeight
  const maxScroll = Math.max(0, root.scrollHeight - viewportHeight)
  const headingTops = headings.map(({ element }) => layoutTop(element))

  let items: ItemOffsets | undefined
  if (measureItems) {
    const zoom = currentZoom(scroller)
    const bounds = scroller.getBoundingClientRect()
    const baseScrollTop = scroller.scrollTop
    const tops: number[] = []
    const bottoms: number[] = []
    for (const { item } of headings) {
      const rect = item.getBoundingClientRect()
      tops.push((rect.top - bounds.top) / zoom + baseScrollTop)
      bottoms.push((rect.bottom - bounds.top) / zoom + baseScrollTop)
    }
    items = { tops, bottoms, scrollerHeight: bounds.height / zoom }
  }

  return { headingTops, maxScroll, viewportHeight, items }
}

function findHeadingBoundary(headingTops: number[], docEdge: number, includeEdge: boolean): number {
  let low = 0
  let high = headingTops.length
  while (low < high) {
    const middle = (low + high) >>> 1
    const top = headingTops[middle]
    if (top < docEdge || (includeEdge && top === docEdge)) low = middle + 1
    else high = middle
  }
  return low
}

function resolveActiveIndex(metrics: TocMetrics, currentScrollY: number): number {
  const { headingTops, maxScroll, viewportHeight } = metrics
  if (currentScrollY >= maxScroll - BOTTOM_TOLERANCE_PX) return headingTops.length - 1
  // Within the final viewport of scroll distance, advance the activation line toward the
  // bottom edge so short trailing sections each highlight before reaching the page bottom.
  const activeEdge = Math.max(READING_LINE_PX, viewportHeight - (maxScroll - currentScrollY))
  return Math.max(0, findHeadingBoundary(headingTops, currentScrollY + activeEdge, true) - 1)
}

function resolveVisibleRange(metrics: TocMetrics, currentScrollY: number, activeIndex: number, isWide: boolean): VisibleRange {
  if (!isWide) return { first: -1, last: -1 }
  // Clamp to include activeIndex so the side indicator always covers the current link.
  const first = Math.min(activeIndex, Math.max(0, findHeadingBoundary(metrics.headingTops, currentScrollY, true) - 1))
  const last = Math.max(activeIndex, findHeadingBoundary(metrics.headingTops, currentScrollY + metrics.viewportHeight, false) - 1)
  return { first, last }
}

function computeIndicator(scroller: HTMLElement, items: ItemOffsets | undefined, visible: VisibleRange, activeIndex: number, shouldReveal: boolean): IndicatorLayout | undefined {
  if (!items || visible.first < 0 || visible.last < visible.first) return undefined
  const top = items.tops[visible.first]
  const bottom = items.bottoms[visible.last]
  const transform = `translateY(${top}px)`
  const height = `${bottom - top}px`
  let revealAt: number | undefined
  if (shouldReveal) {
    const scrollTop = scroller.scrollTop
    const itemTop = items.tops[activeIndex]
    const itemBottom = items.bottoms[activeIndex]
    if (itemTop < scrollTop || itemBottom > scrollTop + items.scrollerHeight) revealAt = itemTop - REVEAL_PADDING_PX
  }
  return { transform, height, revealAt }
}

function mountToc(toc: HTMLElement, article: HTMLElement) {
  const scroller = toc.querySelector<HTMLElement>("[data-toc-scroll]")
  if (!scroller) return undefined
  const headings = collectHeadings(scroller, article)
  if (!headings.length) return undefined

  const indicator = scroller.querySelector<HTMLElement>(".toc-indicator")
  const wide = matchMedia(WIDE_TOC_QUERY)
  const controller = new AbortController()
  const { signal } = controller

  let frame = 0
  let pointerOverList = false
  let activeIndex = -1
  let revealedIndex = -1
  let visible: VisibleRange = { first: -1, last: -1 }
  let indicatorTransform = ""
  let indicatorHeight = ""
  let metrics: TocMetrics | undefined
  let metricsDirty = true

  const refresh = () => {
    frame = 0

    // Measure layout only when invalidated; scroll frames run pure arithmetic over cached offsets.
    const measureItems = Boolean(indicator) && wide.matches
    let layoutChanged = false
    if (metricsDirty || !metrics || (measureItems && !metrics.items)) {
      metrics = measureMetrics(scroller, headings, measureItems)
      metricsDirty = false
      layoutChanged = true
    }

    const currentScrollY = scrollY
    const nextActive = resolveActiveIndex(metrics, currentScrollY)
    const nextVisible = resolveVisibleRange(metrics, currentScrollY, nextActive, wide.matches)
    const shouldReveal = revealedIndex !== nextActive && !pointerOverList
    const layout = indicator ? computeIndicator(scroller, metrics.items, nextVisible, nextActive, shouldReveal) : undefined
    if (layout && shouldReveal) revealedIndex = nextActive

    // Write phase: apply only the diffs from the previous frame.
    if (nextActive !== activeIndex) {
      headings[activeIndex]?.link.removeAttribute("aria-current")
      headings[nextActive].link.setAttribute("aria-current", "location")
      activeIndex = nextActive
    }
    if (nextVisible.first !== visible.first || nextVisible.last !== visible.last) {
      for (let i = Math.max(0, visible.first); i <= visible.last; i++) {
        if (i < nextVisible.first || i > nextVisible.last) headings[i].link.removeAttribute("data-toc-visible")
      }
      for (let i = Math.max(0, nextVisible.first); i <= nextVisible.last; i++) {
        if (i < visible.first || i > visible.last) headings[i].link.setAttribute("data-toc-visible", "")
      }
      visible = nextVisible
    }
    const transform = layout?.transform ?? ""
    const height = layout?.height ?? ""
    indicator?.toggleAttribute("data-toc-active", Boolean(layout))
    if (indicator && (indicatorTransform !== transform || indicatorHeight !== height)) {
      if (layoutChanged) indicator.style.transition = "none"
      indicator.style.transform = transform
      indicator.style.height = height
      if (layoutChanged) {
        // Snap immediately on layout changes so shrinking TOCs never overhang and trigger scroll-fade.
        void indicator.offsetHeight
        indicator.style.transition = ""
      }
      indicatorTransform = transform
      indicatorHeight = height
    }
    if (layout?.revealAt !== undefined) scroller.scrollTop = layout.revealAt
  }

  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(refresh)
  }

  const invalidate = () => {
    metricsDirty = true
    schedule()
  }

  scroller.addEventListener(
    "pointerenter",
    (event) => {
      pointerOverList = event.pointerType !== "touch"
    },
    { signal }
  )
  scroller.addEventListener(
    "pointerleave",
    () => {
      pointerOverList = false
      schedule()
    },
    { signal }
  )
  wide.addEventListener("change", invalidate, { signal })
  refresh()

  // Invalidate cached offsets when layout changes (e.g. font size, web fonts, code fold, images).
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(invalidate) : undefined
  observer?.observe(article)
  observer?.observe(scroller)
  if (scroller.firstElementChild) observer?.observe(scroller.firstElementChild)

  window.addEventListener("scroll", schedule, { passive: true, signal })
  window.addEventListener("resize", invalidate, { signal })
  onAppEvent(document, "yinyang:reading-scroll-end", invalidate, { signal })
  document.fonts?.addEventListener("loadingdone", invalidate, { signal })
  void document.fonts?.ready.then(() => {
    if (!signal.aborted) invalidate()
  })

  return () => {
    controller.abort()
    observer?.disconnect()
    indicator?.removeAttribute("data-toc-active")
    if (frame) cancelAnimationFrame(frame)
  }
}

let cleanupToc: (() => void) | undefined

function unmountToc() {
  cleanupToc?.()
  cleanupToc = undefined
}

function initializeToc() {
  unmountToc()
  const toc = document.querySelector<HTMLElement>("[data-article-toc]")
  const scope = toc?.dataset.articleToc
  const article = scope && document.getElementById(scope)
  if (toc && article) cleanupToc = mountToc(toc, article)
}

let tocInstalled = false

export function installArticleToc() {
  if (tocInstalled) {
    initializeToc()
    return
  }
  tocInstalled = true
  document.addEventListener("astro:before-swap", unmountToc)
  document.addEventListener("astro:after-swap", initializeToc)
  initializeToc()
}
