export interface ReadingPlace {
  month: string
  next?: string
  entry?: string
  top: number
  brief: string[]
  closed: string[]
}

// The outgoing snapshot needs to know which text the restored list will show.
export function savedNotePlace(month: string | undefined) {
  const saved: ReadingPlace | undefined = history.state?.notePlace
  return month && saved?.month === month ? saved : undefined
}

// A note can already be in view below the month that still owns the URL.
// Recreate that boundary before capture, within the normal page preparation budget.
export function prepareNoteReturn(page: Document, navigation: AbortSignal, budget: AbortSignal) {
  const stream = page.querySelector<HTMLElement>(".note-stream")
  const first = stream?.querySelector<HTMLElement>(".note-month")
  if (!stream || !first) return
  const place = savedNotePlace(first.dataset.month)
  if (!place?.next) return
  const entry = document.querySelector<HTMLElement>("[data-entry-detail]")?.dataset.entryDetail
  if (!entry || first.querySelector(`[data-entry-preview="${CSS.escape(entry)}"]`)) return
  const months = stream.dataset.months!.split(",")
  const next = months[months.indexOf(place.month) + 1]
  if (next !== place.next) return
  const signal = AbortSignal.any([navigation, budget])
  return import("./month-source").then(async ({ fetchMonth }) => {
    signal.throwIfAborted()
    const group = await fetchMonth(stream.dataset.root + next + "/", next, signal)
    if (!signal.aborted) first.after(group)
  })
}
