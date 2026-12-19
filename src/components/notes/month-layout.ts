// A new font arriving above the viewport can shift the whole month before
// the next resize callback. Keep the fallback for this mount on slow loads.
export async function prepareMonthLayout(group: HTMLElement, enhancements?: Promise<unknown>) {
  const text = group.textContent
  if (!text) return
  let ready = false
  const font = document.fonts.load('16px "LXGW WenKai GB"', text).then(
    () => {
      ready = true
    },
    () => undefined
  )
  let timer: number | undefined
  const deadline = new Promise<void>((resolve) => {
    timer = window.setTimeout(resolve, 80)
  })
  await Promise.race([Promise.all([font, enhancements]), deadline])
  clearTimeout(timer)
  if (!ready) group.dataset.fontFallback = ""
}

export function stickyHeaderHeight(header: HTMLElement) {
  return getComputedStyle(header).position === "sticky" ? header.getBoundingClientRect().height : 0
}

// Only plain, untitled paragraphs have a viewport-dependent disclosure.
// Read every line height before changing the space reserved for the controls.
export function measureNoteLines(group: HTMLElement) {
  const paragraphs = group.querySelectorAll<HTMLElement>("[data-wrap-check] > .reading > p")
  const wrapped = [...paragraphs].filter((p) => p.offsetHeight > parseFloat(getComputedStyle(p).lineHeight) + 1)
  for (const p of wrapped) p.closest(".note-entry")!.querySelector<HTMLButtonElement>(".entry-toggle")!.hidden = false
  if (wrapped.length) group.querySelector<HTMLButtonElement>(".month-view")!.hidden = false
}
