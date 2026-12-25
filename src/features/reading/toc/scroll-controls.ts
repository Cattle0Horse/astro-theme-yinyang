import { mountReadingScrollIcon } from "./scroll-icon"

function mount(button: HTMLButtonElement) {
  const icon = mountReadingScrollIcon(button)
  let cancel: (() => void) | undefined
  const stop = () => {
    cancel?.()
    cancel = undefined
  }
  const scrollTo = (target: number) => {
    stop()
    const start = scrollY
    const distance = target - start
    if (Math.abs(distance) < 1) return
    const started = performance.now()
    let frame = 0
    const interrupt = () => {
      cancelAnimationFrame(frame)
      cancel = undefined
      for (const type of ["wheel", "touchmove", "pointerdown", "keydown"] as const) window.removeEventListener(type, interrupt, true)
    }
    const step = (now: number) => {
      const progress = Math.min(1, (now - started) / Math.min(900, 280 + Math.sqrt(Math.abs(distance)) * 10))
      const eased = progress ** 3 * (10 + progress * (-15 + 6 * progress))
      window.scrollTo({ top: start + distance * eased, behavior: "instant" })
      if (progress < 1) frame = requestAnimationFrame(step)
      else interrupt()
    }
    cancel = interrupt
    for (const type of ["wheel", "touchmove", "pointerdown", "keydown"] as const) window.addEventListener(type, interrupt, { capture: true, passive: type !== "keydown" })
    frame = requestAnimationFrame(step)
  }
  const refresh = () => {
    const root = document.documentElement
    const max = Math.max(1, root.scrollHeight - root.clientHeight)
    const atTop = scrollY <= 2
    button.style.setProperty("--scroll-progress", String(Math.min(1, Math.max(0, scrollY / max))))
    button.setAttribute("aria-label", atTop ? "滚动到底部" : "回到顶部")
    icon?.show(atTop)
  }
  const controller = new AbortController()
  button.addEventListener("click", () => scrollTo(scrollY <= 2 ? document.documentElement.scrollHeight - innerHeight : 0), { signal: controller.signal })
  window.addEventListener("scroll", refresh, { passive: true, signal: controller.signal })
  refresh()
  return () => {
    controller.abort()
    stop()
    icon?.dispose()
  }
}

let cleanup: (() => void) | undefined

function initialize() {
  cleanup?.()
  const button = document.querySelector<HTMLButtonElement>("[data-reading-scroll-controls] .reading-scroll-button")
  cleanup = button ? mount(button) : undefined
}

let installed = false

export function installScrollControls() {
  if (installed) {
    initialize()
    return
  }
  installed = true
  document.addEventListener("astro:before-swap", () => cleanup?.())
  document.addEventListener("astro:after-swap", initialize)
  initialize()
}
