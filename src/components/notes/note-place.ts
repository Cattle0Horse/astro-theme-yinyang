import { prepareReadingFragment } from "../../lib/reading-resources"
import { pushReadingEntry } from "../../lib/reading-history"

export interface ViewState {
  brief: Set<string>
  closed: Set<string>
}

export interface ReadingPlace {
  month: string
  next?: string
  entry?: string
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
  const neighbor = group.nextElementSibling
  const next = neighbor instanceof HTMLElement && neighbor.getBoundingClientRect().top < innerHeight ? neighbor.dataset.month : undefined
  const notePlace: ReadingPlace = { month: group.dataset.month!, next, entry: visible.dataset.entryPreview, top, brief: [...state.brief], closed: [...state.closed] }
  history.replaceState({ ...history.state, notePlace }, "", url)
}

export function selectMonth(path: string, replace: boolean) {
  const reset = { notePlace: undefined, scrollY: 0 }
  if (replace) history.replaceState({ ...history.state, ...reset }, "", path)
  else pushReadingEntry(path, reset)
}

// A note can already be in view below the month that still owns the URL.
// Recreate that boundary before capture, within the normal page preparation budget.
export function prepareNoteReturn(page: Document, navigation: AbortSignal, budget: AbortSignal) {
  const stream = page.querySelector<HTMLElement>(".note-stream")
  const first = stream?.querySelector<HTMLElement>(".note-month")
  if (!stream || !first) return
  const place = loadNotePlace(first)
  if (!place?.next) return
  const entry = document.querySelector<HTMLElement>("[data-entry-detail]")?.dataset.entryDetail
  if (!entry || first.querySelector(`[data-entry-preview="${CSS.escape(entry)}"]`)) return
  const months = stream.dataset.months!.split(",")
  const next = months[months.indexOf(place.month) + 1]
  if (next !== place.next) return
  const signal = AbortSignal.any([navigation, budget])
  return import("./month-source").then(async ({ fetchMonth, adoptMonth }) => {
    signal.throwIfAborted()
    const result = await fetchMonth(stream.dataset.root + next + "/", next, signal)
    if (signal.aborted) return
    void prepareReadingFragment(result.group)
    first.after(adoptMonth(result, page))
  })
}
