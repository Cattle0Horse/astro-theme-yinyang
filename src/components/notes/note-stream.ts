import type { TransitionBeforePreparationEvent } from "astro:transitions/client"
import { beginNavigationLoading } from "../../lib/client/navigation-loading"
import { installReadingFeature, refreshReadingFeatures } from "../../lib/client/reading-features"
import { scrollToReadingPosition } from "../../lib/client/reading-scroll"
import { mountMonthRail } from "./month-rail"
import { loadNotePlace, restoreNoteFocus, saveNotePlace, selectMonth, type ViewState } from "./note-place"
import { adoptMonth, createMonthSource, prepareMonth } from "./month-source"
import { prepareMonthLayout, stickyHeaderHeight } from "./month-layout"
import { leaveMonth, revealMonth } from "./note-motion"
import { mountNoteMonth } from "./note-views"
import { top, bottom, readingAnchor, createNoteViewport } from "./note-viewport"

function mountStream(stream: HTMLElement) {
  const months = stream.dataset.months!.split(",")
  const list = stream.querySelector<HTMLElement>(".note-window")!
  const messages = stream.querySelector<HTMLElement>(".month-messages")!
  const initial = list.querySelector<HTMLElement>(".note-month")!
  const mast = document.querySelector<HTMLElement>(".site-header")!
  const indices = new Map(months.map((key, i) => [key, i]))
  const index = (group: HTMLElement) => indices.get(group.dataset.month!)!
  const first = () => list.firstElementChild as HTMLElement
  const last = () => list.lastElementChild as HTMLElement
  const controller = new AbortController()
  const { signal } = controller
  const mounted = new Map<number, ReturnType<typeof mountNoteMonth>>()
  const source = createMonthSource(stream, months, signal)
  const failed = new Set<number>()
  const restore = loadNotePlace(initial)
  const state: ViewState = { brief: new Set(restore?.brief), closed: new Set(restore?.closed) }
  let active = index(initial)
  let traversing = false
  let touching = false
  let header = 0
  let frame = 0
  let generation = 0
  let destination: { index: number; replace: boolean; endLoading?: () => void } | undefined
  const extending = new Map<number, { version: number; endLoading?: () => void }>()
  let touchOrigin: { x: number; y: number } | undefined
  let cancelMove: (() => void) | undefined
  let exitMotion: Animation | undefined
  let idle = 0
  const viewport = createNoteViewport(list)
  const control = stream.querySelector<HTMLElement>(".month-rail")
  const rail = control && mountMonthRail(control, months, source.path, jump, signal)
  const headerSize = new ResizeObserver(measure)
  const sizes = new ResizeObserver(() => {
    if (!cancelMove) viewport.reconcile()
    schedule()
  })

  function measure() {
    header = stickyHeaderHeight(mast)
    document.documentElement.style.setProperty("--notes-header", header + "px")
    schedule()
  }

  function save(url?: string) {
    if (traversing || signal.aborted || !stream.isConnected) return
    const group = mounted.get(active)?.group
    if (!group) return
    const visible = readingAnchor(group, header + 64)
    saveNotePlace(group, visible, top(visible), state, url)
  }

  function maintain(anchor: HTMLElement, update: () => void) {
    viewport.maintain(anchor, update)
    schedule()
    save()
  }

  function locate(day: HTMLElement) {
    const offset = parseFloat(getComputedStyle(day.querySelector(".day-mark")!).top)
    const target = scrollY + top(day) - offset
    viewport.makeRoom(target)
    move(day, target)
  }

  function move(node: HTMLElement, target: number) {
    // The last eased step may round to the previous pixel and emit no scrollend.
    // Only a completed move can save the destination, never a popstate interruption.
    cancelMove = scrollToReadingPosition(node, target, settled)
  }

  function endMove() {
    if (!cancelMove) return
    cancelMove = undefined
    schedule()
  }

  function mount(group: HTMLElement) {
    mounted.set(
      index(group),
      mountNoteMonth(group, state, maintain, locate, () => readingAnchor(group, header + 64))
    )
    sizes.observe(group)
  }

  function remove(group: HTMLElement) {
    sizes.unobserve(group)
    const i = index(group)
    mounted.get(i)?.dispose()
    mounted.delete(i)
    group.remove()
  }

  function setLoading(slot: { endLoading?: () => void }, active: boolean) {
    if (active) slot.endLoading ??= beginNavigationLoading()
    else {
      slot.endLoading?.()
      slot.endLoading = undefined
    }
  }

  function clearExtendingLoading() {
    for (const slot of extending.values()) setLoading(slot, false)
  }

  function interrupt() {
    if (!destination) return
    generation++
    destination.endLoading?.()
    destination = undefined
    exitMotion?.cancel()
    exitMotion = undefined
    messages.replaceChildren()
    rail?.select(active)
    schedule()
  }

  function failure(i: number, retry: () => void) {
    if (signal.aborted || failed.has(i)) return
    failed.add(i)
    const box = document.createElement("div")
    box.className = "month-failure"
    const button = document.createElement("button")
    const link = document.createElement("a")
    button.textContent = "重试"
    link.href = source.path(i)
    link.textContent = "直接打开"
    button.onclick = () => {
      box.remove()
      failed.delete(i)
      retry()
    }
    box.append(months[i] + " 暂时无法载入", button, link)
    messages.append(box)
  }

  function insert(group: HTMLElement, above: boolean) {
    function attach() {
      if (above) list.prepend(group)
      else list.append(group)
      mount(group)
      refreshReadingFeatures(group)
    }

    if (above) viewport.preserve(first(), attach)
    else attach()
  }

  async function extend(direction: number) {
    const above = direction < 0
    const edge = above ? first() : last()
    const i = index(edge) + direction
    if (!months[i] || failed.has(i)) return
    const margin = above ? header - top(edge) : bottom(edge) - innerHeight
    const waiting = margin < -1
    const existing = extending.get(i)
    if (existing && existing.version === generation) {
      setLoading(existing, waiting)
      return
    }
    if (margin > innerHeight * 0.75) return
    const version = generation
    const slot: { version: number; endLoading?: () => void } = { version }
    setLoading(slot, waiting)
    extending.set(i, slot)
    const stale = () => signal.aborted || version !== generation || destination || cancelMove || edge !== (above ? first() : last())
    try {
      const snapshot = await source.load(i)
      if (stale()) return
      const month = await prepareMonth(snapshot)
      if (stale()) return
      const group = adoptMonth(month, document)
      insert(group, above)
      if (top(group) < innerHeight && bottom(group) > header) revealMonth(group, above ? -1 : 1)
      schedule()
    } catch {
      if (generation === version) failure(i, () => void extend(direction))
    } finally {
      setLoading(slot, false)
      if (extending.get(i) === slot) extending.delete(i)
    }
  }

  // Retain neighboring months for reversal. A short or collapsed month can share the viewport with several others.
  function trim() {
    if (mounted.size <= 3) return
    const ref = mounted.get(active)!.group
    const removed = [first(), last()].filter((group) => Math.abs(index(group) - active) >= 2 && (bottom(group) <= -innerHeight || top(group) >= innerHeight * 2))
    if (!removed.length) return
    viewport.preserve(ref, () => {
      for (const group of removed) {
        if (group.contains(document.activeElement)) ref.querySelector<HTMLElement>(".one-month")?.focus({ preventScroll: true })
        remove(group)
      }
      refreshReadingFeatures(null)
    })
    schedule()
  }

  // A pull that began while reading must not become a refresh when the
  // newest month arrives or the same gesture reaches the top of the page.
  function updateStart() {
    const atStart = scrollY <= 0 && index(first()) === 0
    if (!touching || !atStart) stream.toggleAttribute("data-at-start", atStart)
  }

  function onTouch(event: TouchEvent) {
    touching = event.touches.length > 0
    const touch = event.type === "touchstart" && event.touches.length === 1 ? event.touches[0] : undefined
    touchOrigin = touch ? { x: touch.clientX, y: touch.clientY } : undefined
    updateStart()
  }

  function pinTarget(group: HTMLElement) {
    if (top(group) >= header) return group
    const anchor = readingAnchor(group, header + 64)
    if (anchor !== group && top(anchor) >= header) return anchor
    const next = group.nextElementSibling
    return next instanceof HTMLElement && top(next) < innerHeight ? next : group
  }

  function sync() {
    frame = 0
    updateStart()
    if (signal.aborted || cancelMove || destination) return
    viewport.reconcile()
    let group = first()
    while (group.nextElementSibling instanceof HTMLElement && top(group.nextElementSibling) <= header + 27) group = group.nextElementSibling
    const i = index(group)
    if (i !== active) {
      active = i
      viewport.pin(pinTarget(group))
      rail?.select(i)
      save(source.path(i))
    }
    trim()
    void extend(-1)
    void extend(1)
  }

  function schedule() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(sync)
  }

  async function jump(i: number) {
    if (traversing || !months[i] || i === (destination?.index ?? active)) return
    messages.replaceChildren()
    failed.clear()
    const version = ++generation
    exitMotion?.cancel()
    exitMotion = undefined
    const previous = destination
    const existing = mounted.get(i)
    // Start the new loading token before releasing the previous ones so the
    // global indicator transitions seamlessly across consecutive jumps.
    const endLoading = existing ? undefined : beginNavigationLoading()
    previous?.endLoading?.()
    clearExtendingLoading()
    // A previous move may settle while the new month is loading. All further
    // steps in that chain still replace the same history entry.
    const replace = !!cancelMove || !!previous?.replace
    destination = { index: i, replace, endLoading }
    // Step from the requested month even while its response is still pending.
    rail?.select(i)
    const distant = !existing && (i < index(first()) - 1 || i > index(last()) + 1)
    if (!existing) {
      const keep = new Set([i - 1, i, i + 1])
      if (!distant) {
        keep.add(index(first()) - 1)
        keep.add(index(last()) + 1)
      }
      source.discardExcept(keep)
    }
    try {
      // Let the current scroll continue until the next target can take over.
      const snapshot = existing ? undefined : await source.load(i)
      if (signal.aborted || version !== generation) return
      const incoming = snapshot ? await prepareMonth(snapshot) : undefined
      if (signal.aborted || version !== generation) return
      const direction = i > active ? 1 : -1
      const skipScroll = existing ? Math.abs(top(existing.group) - header) > innerHeight * 3 : distant
      if (skipScroll) {
        const leaving = mounted.get(active)?.group
        if (leaving) {
          exitMotion = leaveMonth(leaving)
          await exitMotion.finished.catch(() => {})
          if (signal.aborted || version !== generation) return
          exitMotion = undefined
        }
      }
      if (!replace) save()
      if (incoming) {
        if (distant) for (const month of mounted.values()) remove(month.group)
        insert(adoptMonth(incoming, document), !distant && i < index(first()))
      }
      const month = mounted.get(i)!
      month.open()
      const group = month.group
      active = i
      selectMonth(source.path(i), replace)
      const target = scrollY + top(group) - header
      if (skipScroll || Math.abs(target - scrollY) > innerHeight * 3) {
        cancelMove?.()
        window.scrollTo(0, target)
        revealMonth(group, direction)
        save()
      } else move(group, target)
      viewport.pin(group)
    } catch {
      if (generation === version) {
        rail?.select(active)
        failure(i, () => void jump(i))
      }
    } finally {
      endLoading?.()
      if (generation === version) {
        destination = undefined
        schedule()
      }
    }
  }

  function settled() {
    if (!cancelMove && !destination) save()
  }

  function beforeNavigation(event: Event) {
    if (event.defaultPrevented) return
    interrupt()
    const navigation = event as TransitionBeforePreparationEvent
    if (navigation.navigationType !== "traverse") return save()
    // popstate has already selected the destination. A late scrollend on
    // this page must never write its position into the incoming entry.
    traversing = true
    navigation.signal.addEventListener(
      "abort",
      () => {
        traversing = false
      },
      { once: true, signal }
    )
  }

  headerSize.observe(mast)
  measure()
  const firstPaint = stream.hasAttribute("data-initialized")
  if (!firstPaint) void prepareMonthLayout(initial)
  for (const group of list.querySelectorAll<HTMLElement>(":scope > .note-month")) mount(group)
  rail?.select(active)
  if (!location.hash && (restore || (active !== 0 && !firstPaint))) {
    viewport.restore(initial, restore, header)
    restoreNoteFocus(list, restore?.focus)
  }
  updateStart()
  for (const type of ["touchstart", "touchend", "touchcancel"] as const) window.addEventListener(type, onTouch, { passive: true, signal })
  window.addEventListener(
    "scroll",
    () => {
      schedule()
      if (!("onscrollend" in document)) {
        clearTimeout(idle)
        idle = window.setTimeout(settled, 160)
      }
    },
    { signal, passive: true }
  )
  document.addEventListener("scrollend", settled, { signal })
  document.addEventListener("yinyang:reading-scroll-end", endMove, { signal })
  window.addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey || Math.abs(event.deltaY) < 1 || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      interrupt()
    },
    { passive: true, signal }
  )
  window.addEventListener(
    "touchmove",
    (event) => {
      if (event.touches.length !== 1 || !touchOrigin || control?.contains(event.target as Node)) return
      const touch = event.touches[0]!
      const dx = Math.abs(touch.clientX - touchOrigin.x)
      const dy = Math.abs(touch.clientY - touchOrigin.y)
      if (dy >= 6 && dy >= dx) interrupt()
    },
    { passive: true, signal }
  )
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0 || !event.isPrimary || !(event.target instanceof Node)) return
      if (list.contains(event.target)) interrupt()
    },
    { signal }
  )
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return
      if (list.querySelector("[data-peeking]") || document.querySelector("dialog:is([open], :popover-open)")) return
      interrupt()
    },
    { signal }
  )
  document.addEventListener("astro:before-preparation", beforeNavigation, { signal })
  return () => {
    destination?.endLoading?.()
    clearExtendingLoading()
    controller.abort()
    exitMotion?.cancel()
    clearTimeout(idle)
    cancelAnimationFrame(frame)
    headerSize.disconnect()
    sizes.disconnect()
    document.documentElement.style.removeProperty("--notes-header")
    for (const month of mounted.values()) month.dispose()
  }
}

installReadingFeature(".note-stream", mountStream)
