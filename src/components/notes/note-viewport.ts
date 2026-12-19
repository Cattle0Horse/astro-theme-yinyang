import type { ReadingPlace } from "./note-place"

// A Note's entrance may still be translating it when Astro saves the history entry.
export const top = (node: HTMLElement) =>
  node.classList.contains("note-entry") && node.offsetParent ? node.offsetParent.getBoundingClientRect().top + node.offsetTop : node.getBoundingClientRect().top

export const bottom = (node: HTMLElement) => node.getBoundingClientRect().bottom

export function readingAnchor(group: HTMLElement, start: number) {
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

export function createNoteViewport(list: HTMLElement) {
  let pinned: HTMLElement | undefined
  let pinnedY = 0
  let reservedY = 0

  function pin(node: HTMLElement) {
    pinned = node
    pinnedY = top(node) + scrollY
  }

  function correctPosition() {
    if (!pinned?.isConnected) return
    const next = top(pinned) + scrollY
    if (scrollY > 0 && Math.abs(next - pinnedY) >= 1) window.scrollBy(0, next - pinnedY)
    pinnedY = next
  }

  // Put a floor under the list before it shrinks. The browser must not clamp
  // scrollY on a later animation frame or while the next month is loading.
  function makeRoom(y: number) {
    reservedY = Math.max(0, y)
    // The document scroll height includes empty viewport space when the
    // restored months are collapsed and their neighbors haven't arrived yet.
    const footer = bottom(document.body) - bottom(list)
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
    pin(ref.closest<HTMLElement>(".note-month")!)
  }

  // Inserting and removing months above the viewport use the same reference.
  function preserve(group: HTMLElement, change: () => void) {
    const y = top(group)
    change()
    const target = scrollY + top(group) - y
    if (target + innerHeight > document.documentElement.scrollHeight) makeRoom(target)
    window.scrollTo(0, target)
    pin(group)
  }

  function restore(initial: HTMLElement, place: ReadingPlace | undefined, header: number) {
    const entry = place?.entry && initial.querySelector<HTMLElement>(`[data-entry-preview="${CSS.escape(place.entry)}"]`)
    const ref = entry || initial
    const y = scrollY + top(ref) - (place?.top ?? header)
    makeRoom(y)
    window.scrollTo(0, y)
    pin(ref)
  }

  function reconcile() {
    // A late image can move the next heading before its resize callback runs.
    correctPosition()
    if (reservedY > scrollY + 1) makeRoom(scrollY)
  }

  return { pin, maintain, preserve, makeRoom, restore, reconcile }
}
