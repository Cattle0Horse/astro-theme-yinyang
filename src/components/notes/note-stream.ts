import { installReadingFeature, refreshReadingFeatures } from "../../lib/reading-features"
import { scrollToReadingPosition } from "../../lib/reading-scroll"
import { mountMonthRail } from "./month-rail"
import { savedNotePlace, type ReadingPlace } from "./note-place"
import { fetchMonth } from "./month-source"
import { leaveMonth, revealMonth } from "./note-motion"
import { mountNoteMonth, type ViewState } from "./note-views"

// A Note's entrance may still be translating it when Astro saves the history entry.
const top = (node: HTMLElement) =>
  node.classList.contains("note-entry") && node.offsetParent ? node.offsetParent.getBoundingClientRect().top + node.offsetTop : node.getBoundingClientRect().top
const bottom = (node: HTMLElement) => node.getBoundingClientRect().bottom

function readingAnchor(group: HTMLElement, start: number) {
  if (group.hasAttribute("data-closed")) return group
  const entries = group.getElementsByClassName("note-entry") as HTMLCollectionOf<HTMLElement>
  let low = 0,
    high = entries.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    const entry = entries[middle]!
    if (top(entry) + entry.offsetHeight <= start) low = middle + 1
    else high = middle
  }
  const entry = entries[low]
  return entry && top(entry) < innerHeight ? entry : group
}

function mountStream(stream: HTMLElement) {
  const months = stream.dataset.months!.split(",")
  const root = stream.dataset.root!
  const path = (i: number) => root + months[i] + "/"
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
  const mounted = new Map<HTMLElement, ReturnType<typeof mountNoteMonth>>()
  const pending = new Map<number, { task: Promise<HTMLElement>; controller: AbortController }>()
  const failed = new Map<number, HTMLElement>()
  const restore = savedNotePlace(initial.dataset.month)
  const state: ViewState = { brief: new Set(restore?.brief), closed: new Set(restore?.closed) }
  let active = index(initial)
  let header = 0
  let frame = 0
  let generation = 0
  let destination: { index: number; replace: boolean } | undefined
  let cancelMove: (() => void) | undefined
  let exitMotion: Animation | undefined
  let idle = 0
  let reservedY = 0
  const control = stream.querySelector<HTMLElement>(".month-rail")
  const rail = control && mountMonthRail(control, months, path, jump, signal)
  const viewport = new ResizeObserver(measure)
  const sizes = new ResizeObserver(() => {
    correctPosition()
    schedule()
  })
  let pinned: HTMLElement | undefined
  let pinnedY = 0

  function measure() {
    header = getComputedStyle(mast).position === "sticky" ? mast.getBoundingClientRect().height : 0
    document.documentElement.style.setProperty("--notes-header", header + "px")
    schedule()
  }

  function pin(node: HTMLElement) {
    pinned = node
    pinnedY = top(node) + scrollY
  }

  function correctPosition() {
    if (!pinned?.isConnected || cancelMove) return
    const next = top(pinned) + scrollY
    if (scrollY > 0 && Math.abs(next - pinnedY) >= 1) window.scrollBy(0, next - pinnedY)
    pinnedY = next
  }

  function place(): ReadingPlace {
    const group = [...mounted.keys()].find((node) => index(node) === active) ?? first()
    const visible = readingAnchor(group, header + 64)
    const neighbor = group.nextElementSibling
    const next = neighbor instanceof HTMLElement && top(neighbor) < innerHeight ? neighbor.dataset.month : undefined
    return { month: group.dataset.month!, next, entry: visible.dataset.entryPreview, top: top(visible), brief: [...state.brief], closed: [...state.closed] }
  }

  function save(url = location.href) {
    if (signal.aborted || !stream.isConnected || !mounted.size) return
    history.replaceState({ ...history.state, notePlace: place() }, "", url)
  }

  // Put a floor under the list before it shrinks. The browser must not clamp
  // scrollY on a later animation frame or while the next month is loading.
  function makeRoom(y: number) {
    reservedY = Math.max(0, y)
    const footer = document.documentElement.scrollHeight - scrollY - bottom(list)
    const height = reservedY + innerHeight - (scrollY + top(list)) - footer
    list.style.minHeight = reservedY > 0 ? Math.max(0, Math.ceil(height)) + "px" : ""
  }

  function maintain(anchor: HTMLElement, update: () => void) {
    const y = anchor.classList.contains("note-entry") ? Math.max(top(anchor), parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0) : top(anchor)
    const ref = anchor.classList.contains("month-dock") ? anchor.parentElement! : anchor
    const target = scrollY + top(ref) - y
    makeRoom(target)
    update()
    window.scrollTo(0, scrollY + top(ref) - y)
    pin(anchor.classList.contains("month-dock") ? ref : ref.closest<HTMLElement>(".note-month")!)
    schedule()
    save()
  }

  function locate(day: HTMLElement) {
    const offset = parseFloat(getComputedStyle(day.querySelector(".day-mark")!).top)
    const target = scrollY + top(day) - offset
    makeRoom(target)
    move(day, target)
  }

  function move(node: HTMLElement, target: number) {
    cancelMove = scrollToReadingPosition(node, target)
  }

  function endMove() {
    if (!cancelMove) return
    cancelMove = undefined
    schedule()
  }

  function mount(group: HTMLElement) {
    mounted.set(
      group,
      mountNoteMonth(group, state, maintain, locate, () => readingAnchor(group, header + 64))
    )
    sizes.observe(group)
  }

  function remove(group: HTMLElement) {
    sizes.unobserve(group)
    mounted.get(group)?.dispose()
    mounted.delete(group)
    group.remove()
  }

  function request(i: number) {
    const current = pending.get(i)
    if (current) return current.task
    const controller = new AbortController()
    const task = fetchMonth(path(i), months[i]!, controller.signal).finally(() => {
      if (pending.get(i)?.controller === controller) pending.delete(i)
    })
    pending.set(i, { controller, task })
    return task
  }

  function discardRequests(keep?: number) {
    for (const [i, request] of pending) {
      if (keep === i) continue
      request.controller.abort()
      pending.delete(i)
    }
  }

  function interrupt() {
    if (!destination) return
    generation++
    destination = undefined
    exitMotion?.cancel()
    discardRequests()
    messages.replaceChildren()
    rail?.select(active)
    schedule()
  }

  function failure(i: number, retry: () => void) {
    if (signal.aborted || failed.has(i)) return
    const box = document.createElement("div")
    failed.set(i, box)
    box.className = "month-failure"
    const button = document.createElement("button")
    const link = document.createElement("a")
    button.textContent = "重试"
    link.href = path(i)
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
    const old = first()
    const y = top(old)
    if (above) list.prepend(group)
    else list.append(group)
    mount(group)
    refreshReadingFeatures(group)
    if (above) {
      window.scrollBy(0, top(old) - y)
      pin(old)
    }
  }

  async function extend(direction: number) {
    const above = direction < 0
    const edge = above ? first() : last()
    const i = index(edge) + direction
    if (!months[i] || pending.has(i) || failed.has(i)) return
    const version = generation
    try {
      const group = await request(i)
      if (signal.aborted || version !== generation || destination || cancelMove || edge !== (above ? first() : last())) return
      insert(group, above)
      if (top(group) < innerHeight && bottom(group) > header) revealMonth(group, above ? -1 : 1)
      schedule()
    } catch {
      if (generation === version) failure(i, () => void extend(direction))
    }
  }

  // Retain neighboring months for reversal. A short or collapsed month can share the viewport with several others.
  function trim() {
    if (mounted.size <= 3) return
    const ref = [...mounted.keys()].find((node) => index(node) === active)!
    const y = top(ref)
    let removed = false
    for (const group of [first(), last()]) {
      if (Math.abs(index(group) - active) < 2) continue
      if (bottom(group) > -innerHeight && top(group) < innerHeight * 2) continue
      if (group.contains(document.activeElement)) ref.querySelector<HTMLElement>(".one-month")?.focus({ preventScroll: true })
      remove(group)
      removed = true
    }
    if (removed) {
      refreshReadingFeatures(null)
      window.scrollBy(0, top(ref) - y)
      pin(ref)
      schedule()
    }
  }

  function sync() {
    frame = 0
    if (signal.aborted || cancelMove || destination) return
    // A late image can move the next heading before its resize callback runs.
    // Restore the reading anchor before deciding which month owns the viewport.
    correctPosition()
    if (reservedY > scrollY + 1) makeRoom(scrollY)
    let group = first()
    while (group.nextElementSibling instanceof HTMLElement && top(group.nextElementSibling) <= header + 27) group = group.nextElementSibling
    const i = index(group)
    if (i !== active) {
      active = i
      pin(group)
      rail?.select(i)
      save(path(i))
    }
    trim()
    if (top(first()) > header - innerHeight * 0.75) void extend(-1)
    if (bottom(last()) < innerHeight * 1.75) void extend(1)
  }

  function schedule() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(sync)
  }

  async function jump(i: number) {
    if (!months[i] || i === (destination?.index ?? active)) return
    messages.replaceChildren()
    failed.clear()
    const version = ++generation
    exitMotion?.cancel()
    // A previous move may settle while the new month is loading. All further
    // steps in that chain still replace the same history entry.
    const replace = !!cancelMove || !!destination?.replace
    destination = { index: i, replace }
    // Step from the requested month even while its response is still pending.
    rail?.select(i)
    discardRequests(i)
    const loading = document.createElement("span")
    const timer = window.setTimeout(() => {
      if (version === generation && !signal.aborted) {
        loading.textContent = "正在载入 " + months[i]
        messages.append(loading)
      }
    }, 200)
    const existing = [...mounted.keys()].find((node) => index(node) === i)
    try {
      // Let the current scroll continue until the next target can take over.
      const group = existing ?? (await request(i))
      if (signal.aborted || version !== generation) return
      const direction = i > active ? 1 : -1
      const distant = !existing && (i < index(first()) - 1 || i > index(last()) + 1)
      const skipScroll = distant || (!!existing && Math.abs(top(group) - header) > innerHeight * 3)
      if (skipScroll) {
        const leaving = [...mounted.keys()].find((node) => index(node) === active)
        if (leaving) {
          window.clearTimeout(timer)
          loading.remove()
          exitMotion = leaveMonth(leaving)
          await exitMotion.finished.catch(() => {})
          if (signal.aborted || version !== generation) return
          exitMotion = undefined
        }
      }
      if (!replace) save()
      if (distant) {
        for (const node of mounted.keys()) remove(node)
        list.append(group)
        mount(group)
        refreshReadingFeatures(group)
      } else if (!existing) insert(group, i < index(first()))
      mounted.get(group)!.open()
      active = i
      const next = { ...history.state, notePlace: undefined, scrollY: 0 }
      if (replace) history.replaceState(next, "", path(i))
      else history.pushState(next, "", path(i))
      const target = scrollY + top(group) - header
      if (skipScroll || Math.abs(target - scrollY) > innerHeight * 3) {
        cancelMove?.()
        window.scrollTo(0, target)
        revealMonth(group, direction)
      } else move(group, target)
      pin(group)
    } catch {
      if (generation === version) {
        rail?.select(active)
        failure(i, () => void jump(i))
      }
    } finally {
      window.clearTimeout(timer)
      loading.remove()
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
    interrupt()
    if ((event as { navigationType?: string }).navigationType !== "traverse") save()
  }

  viewport.observe(mast)
  measure()
  for (const group of list.querySelectorAll<HTMLElement>(":scope > .note-month")) mount(group)
  rail?.select(active)
  if (!location.hash) {
    const entry = restore?.entry && initial.querySelector<HTMLElement>(`[data-entry-preview="${CSS.escape(restore.entry)}"]`)
    const ref = entry || initial
    if (restore || active !== 0) {
      const y = scrollY + top(ref) - (restore?.top ?? header)
      makeRoom(y)
      window.scrollTo(0, y)
      pin(ref)
    }
  }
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
  window.addEventListener("wheel", interrupt, { passive: true, signal })
  window.addEventListener(
    "touchmove",
    (event) => {
      if (!control?.contains(event.target as Node)) interrupt()
    },
    { passive: true, signal }
  )
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (!(event.target instanceof Element && event.target.closest(".month-rail a"))) interrupt()
    },
    { signal }
  )
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") interrupt()
    },
    { signal }
  )
  document.addEventListener("astro:before-preparation", beforeNavigation, { signal })
  return () => {
    controller.abort()
    exitMotion?.cancel()
    discardRequests()
    clearTimeout(idle)
    cancelAnimationFrame(frame)
    viewport.disconnect()
    sizes.disconnect()
    document.documentElement.style.removeProperty("--notes-header")
    for (const month of mounted.values()) month.dispose()
  }
}

installReadingFeature(".note-stream", mountStream)
