import { createSoftDrag } from "../../lib/client/reading/soft-drag"

export function mountMonthRail(rail: HTMLElement, months: string[], path: (index: number) => string, jump: (index: number) => void, signal: AbortSignal) {
  const track = rail.querySelector<HTMLElement>(".month-track")!
  const slider = track.querySelector("input")!
  const grip = track.querySelector<HTMLElement>(".month-grip")!
  const label = grip.querySelector("span")!
  const hint = track.querySelector("output")!
  const links = [...rail.querySelectorAll<HTMLAnchorElement>("a[data-step]")]
  const softDrag = createSoftDrag(grip, { restSize: 32, baseRadius: 6 })
  const max = months.length - 1
  const percent = (value: number) => (100 * value) / max + "%"
  let selected = slider.valueAsNumber
  let press: { id: number; y: number; dragging: boolean; trackTop: number; trackHeight: number; overscroll: number } | undefined
  let hoverTimer = 0
  let cancelled = false
  slider.disabled = false
  rail.dataset.ready = ""

  // CSS starts the entrance on first paint, independently of module loading.
  let entered = false

  function finishEntrance() {
    if (entered) return
    entered = true
    for (const animation of rail.getAnimations({ subtree: true })) {
      if (animation instanceof CSSAnimation) animation.finish()
    }
  }

  rail.addEventListener("focusin", finishEntrance, { once: true, signal })
  rail.addEventListener("pointerdown", finishEntrance, { once: true, signal })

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
    finishEntrance()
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
  }

  function finish(cancel = false) {
    if (!press) return
    const { trackHeight } = press
    const i = cancel ? selected : Math.round(slider.valueAsNumber)
    press = undefined
    delete rail.dataset.press
    delete rail.dataset.drag
    hideHint()
    slider.step = "1"
    slider.value = String(i)
    paint(i)
    if (cancel) softDrag.reset()
    else softDrag.release((i / max) * trackHeight)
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
      const rect = track.getBoundingClientRect()
      press = { id: e.pointerId, y: e.clientY, dragging: false, trackTop: rect.top, trackHeight: rect.height, overscroll: 0 }
      rail.dataset.press = ""
      softDrag.start((slider.valueAsNumber / max) * rect.height, grip.offsetHeight)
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
      if (press?.dragging) softDrag.move((slider.valueAsNumber / max) * press.trackHeight, press.overscroll)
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
        if (press.id === e.pointerId && press.dragging) {
          const bottom = press.trackTop + press.trackHeight
          press.overscroll = e.clientY < press.trackTop ? e.clientY - press.trackTop : e.clientY > bottom ? e.clientY - bottom : 0
          softDrag.move((slider.valueAsNumber / max) * press.trackHeight, press.overscroll)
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
        if (press || rail.hasAttribute("data-hint")) e.preventDefault()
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
  signal.addEventListener(
    "abort",
    () => {
      hideHint()
      softDrag.destroy()
    },
    { once: true }
  )
  return { select }
}
