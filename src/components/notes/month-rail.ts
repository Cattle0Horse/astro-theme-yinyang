import { revealMonthRail } from "./note-motion"

export function mountMonthRail(rail: HTMLElement, months: string[], path: (index: number) => string, jump: (index: number) => void, signal: AbortSignal) {
  const track = rail.querySelector<HTMLElement>(".month-track")!
  const slider = track.querySelector("input")!
  const label = track.querySelector(".month-grip span")!
  const hint = track.querySelector("output")!
  const axis = track.querySelector<HTMLElement>(".month-axis")!
  const links = [...rail.querySelectorAll<HTMLAnchorElement>("a[data-step]")]
  const max = months.length - 1
  const percent = (value: number) => (100 * value) / max + "%"
  let selected = -1
  let press: { id: number; y: number; dragging: boolean } | undefined
  let hoverTimer = 0
  let cancelled = false
  rail.style.setProperty("--count", String(months.length))
  rail.dataset.ready = ""
  track.hidden = false

  // Decorative marks may be sparse, but the input keeps every published month.
  function renderTicks(height: number) {
    const intervals = Math.min(max, Math.max(1, Math.floor(height / 16)))
    if (axis.childElementCount === intervals + 1) return
    axis.replaceChildren(
      ...Array.from({ length: intervals + 1 }, (_, i) => {
        const mark = document.createElement("i")
        mark.style.top = percent(Math.round((i * max) / intervals))
        return mark
      })
    )
  }

  const ticks = new ResizeObserver(([size]) => {
    if (size) renderTicks(size.contentRect.height)
  })
  ticks.observe(track)
  signal.addEventListener("abort", () => ticks.disconnect(), { once: true })

  function hideHint() {
    clearTimeout(hoverTimer)
    delete rail.dataset.hint
  }

  function showHint(value: number) {
    const month = months[Math.round(value)]!
    hint.textContent = month.replace("-", " / ")
    rail.style.setProperty("--hint", percent(value))
    rail.dataset.hint = ""
  }

  function paint(value: number) {
    const month = months[Math.round(value)]!
    label.textContent = Number(month.slice(-2)) + "月"
    slider.setAttribute("aria-valuetext", month.replace("-", " 年 ") + " 月")
    rail.style.setProperty("--point", percent(value))
    if (press?.dragging) showHint(value)
  }

  function select(index: number) {
    if (index === selected) return
    const initial = selected === -1
    selected = index
    if (!press) {
      slider.value = String(index)
      paint(index)
    }
    rail.style.setProperty("--origin", percent(index))
    for (const link of links) {
      const i = index + Number(link.dataset.step)
      const target = months[i]
      // Keep focus on the last activated arrow when removing its href.
      link.tabIndex = target ? 0 : -1
      if (target) link.href = path(i)
      else link.removeAttribute("href")
      link.setAttribute("aria-disabled", String(!target))
      link.setAttribute("aria-label", (i < index ? "较新的月份" : "更早的月份") + (target ? " " + target : ""))
    }
    if (initial) {
      renderTicks(track.clientHeight)
      revealMonthRail(rail, axis, links, signal)
    }
  }

  function finish(cancel = false) {
    if (!press) return
    const i = cancel ? selected : Math.round(slider.valueAsNumber)
    press = undefined
    delete rail.dataset.drag
    hideHint()
    slider.step = "1"
    slider.value = String(i)
    paint(i)
    if (i !== selected) jump(i)
  }

  for (const link of links) {
    link.addEventListener(
      "click",
      (e) => {
        if (!link.hasAttribute("href") || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        jump(selected + Number(link.dataset.step))
      },
      { signal }
    )
  }
  slider.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || !e.isPrimary) return
      hideHint()
      cancelled = false
      press = { id: e.pointerId, y: e.clientY, dragging: false }
      slider.setPointerCapture(e.pointerId)
      slider.step = "any"
    },
    { signal }
  )
  slider.addEventListener(
    "input",
    () => {
      if (cancelled) {
        slider.value = String(selected)
        return
      }
      if (!press || press.dragging) paint(slider.valueAsNumber)
    },
    { signal }
  )
  slider.addEventListener(
    "change",
    () => {
      if (!press && !cancelled && slider.valueAsNumber !== selected) jump(slider.valueAsNumber)
    },
    { signal }
  )
  slider.addEventListener(
    "pointermove",
    (e) => {
      if (press) {
        if (press.id === e.pointerId && !press.dragging && Math.abs(e.clientY - press.y) >= 5) {
          press.dragging = true
          rail.dataset.drag = ""
          paint(slider.valueAsNumber)
        }
        return
      }
      if (e.pointerType !== "mouse" || cancelled || e.buttons) return
      const { top, height } = track.getBoundingClientRect()
      const i = Math.round(max * Math.min(1, Math.max(0, (e.clientY - top) / height)))
      clearTimeout(hoverTimer)
      if (rail.hasAttribute("data-hint")) showHint(i)
      else
        hoverTimer = window.setTimeout(() => {
          if (slider.matches(":hover") && !press) showHint(i)
        }, 180)
    },
    { signal }
  )
  slider.addEventListener(
    "pointerleave",
    () => {
      if (!press) hideHint()
    },
    { signal }
  )
  slider.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        cancelled = !!press
        finish(true)
        hideHint()
      } else cancelled = false
    },
    { signal }
  )
  window.addEventListener(
    "pointerup",
    (event) => {
      if (press?.id === event.pointerId) finish()
      cancelled = false
    },
    { signal }
  )
  window.addEventListener(
    "pointercancel",
    (event) => {
      if (press?.id === event.pointerId) finish(true)
    },
    { signal }
  )
  window.addEventListener(
    "blur",
    () => {
      hideHint()
      finish(true)
    },
    { signal }
  )
  signal.addEventListener("abort", hideHint, { once: true })
  return { select }
}
