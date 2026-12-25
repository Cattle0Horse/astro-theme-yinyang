// Wait briefly for the font and enhancements so cached loads paint with final metrics.
// Slow loads render with the fallback first and swap once the font finishes loading.
export async function prepareMonthLayout(group: HTMLElement, enhancements?: Promise<unknown>) {
  const text = group.textContent
  if (!text) return
  const font = document.fonts.load('16px "LXGW WenKai GB"', text).catch(() => undefined)
  let timer: number | undefined
  const deadline = new Promise<void>((resolve) => {
    timer = window.setTimeout(resolve, 80)
  })
  await Promise.race([Promise.all([font, enhancements]), deadline])
  clearTimeout(timer)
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
