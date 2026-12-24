import { pushReadingEntry } from "../../lib/client/reading-history"
import { saveMonthSnapshot } from "./month-snapshot"

export interface ViewState {
  brief: Set<string>
  closed: Set<string>
}

export interface ReadingPlace {
  month: string
  following: string[]
  entry?: string
  focus?: { entry: string; time: boolean }
  top: number
  brief: string[]
  closed: string[]
}

// The incoming snapshot and the mounted timeline must agree on which view to restore.
export function loadNotePlace(first: HTMLElement | null | undefined) {
  const saved: ReadingPlace | undefined = history.state?.notePlace
  if (!first || !saved || saved.month !== first.dataset.month || !Number.isFinite(saved.top)) return
  if (!Array.isArray(saved.brief) || !Array.isArray(saved.closed)) return
  return saved
}

export function saveNotePlace(group: HTMLElement, visible: HTMLElement, top: number, state: ViewState, url = location.href) {
  const following: string[] = []
  for (let neighbor = group.nextElementSibling; neighbor instanceof HTMLElement && neighbor.getBoundingClientRect().top < innerHeight; neighbor = neighbor.nextElementSibling) {
    following.push(neighbor.dataset.month!)
  }
  const link = document.activeElement
  const focus =
    link instanceof HTMLAnchorElement && link.matches(".note-entry :is(.entry-name, .note-entry-time):focus-visible")
      ? { entry: link.pathname, time: link.classList.contains("note-entry-time") }
      : undefined
  const notePlace: ReadingPlace = { month: group.dataset.month!, following, entry: visible.dataset.entryPreview, top, focus, brief: [...state.brief], closed: [...state.closed] }
  history.replaceState({ ...history.state, notePlace }, "", url)
}

export function restoreNoteFocus(list: HTMLElement, focus: ReadingPlace["focus"]) {
  if (!focus || typeof focus.entry !== "string" || document.activeElement !== document.body) return
  const link = list.querySelector<HTMLAnchorElement>(`[data-entry-preview="${CSS.escape(focus.entry)}"] ${focus.time ? ".note-entry-time" : ".entry-name"}`)
  const rect = link?.getBoundingClientRect()
  if (rect && rect.bottom > 0 && rect.top < innerHeight) link?.focus({ preventScroll: true })
}

export function selectMonth(path: string, replace: boolean) {
  const reset = { notePlace: undefined, scrollY: 0 }
  if (replace) history.replaceState({ ...history.state, ...reset }, "", path)
  else pushReadingEntry(path, reset)
}

// Snapshot the incoming month before swap, and on history returns also
// restore a contiguous sequence that still matches the current archive.
export function prepareNoteNavigation(page: Document, traverse: boolean, navigation: AbortSignal, budget: AbortSignal) {
  const stream = page.querySelector<HTMLElement>(".note-stream")
  const first = stream?.querySelector<HTMLElement>(".note-month")
  if (!stream || !first) return
  saveMonthSnapshot(first)
  if (!traverse) return
  const place = loadNotePlace(first)
  if (!Array.isArray(place?.following) || !place.following.length) return
  const months = stream.dataset.months!.split(",")
  const start = months.indexOf(place.month) + 1
  if (!start || place.following.some((month, i) => month !== months[start + i])) return
  return import("./month-source").then(({ prepareVisibleMonths }) => {
    if (navigation.aborted || budget.aborted) return
    return prepareVisibleMonths(stream, first, place.following, navigation, budget)
  })
}
