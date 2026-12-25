const trigger = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>("[data-tooltip]") : null)

function mountTooltip(bubble: HTMLElement) {
  let active: HTMLElement | null = null
  let timeout = 0
  const inside = (target: EventTarget | null) => target instanceof Node && bubble.contains(target)
  const refresh = () => {
    if (!active || !active.isConnected) return
    bubble.textContent = active.dataset.tooltip || active.getAttribute("aria-label") || ""
    if (!bubble.matches(":popover-open")) bubble.showPopover()
    const { width, height } = bubble.getBoundingClientRect()
    const anchor = active.getBoundingClientRect()
    const center = anchor.left + anchor.width / 2
    const left = Math.max(8, Math.min(center - width / 2, document.documentElement.clientWidth - width - 8))
    const below = anchor.top < height + 12
    bubble.style.left = left + "px"
    bubble.style.top = (below ? anchor.bottom + 4 : anchor.top - height - 4) + "px"
    bubble.style.setProperty("--tooltip-arrow", center - left + "px")
    bubble.toggleAttribute("data-below", below)
  }
  const observer = new MutationObserver(refresh)
  const hide = () => {
    window.clearTimeout(timeout)
    observer.disconnect()
    active = null
    if (bubble.matches(":popover-open")) bubble.hidePopover()
  }
  const show = (target: HTMLElement, delay: number) => {
    hide()
    active = target
    timeout = window.setTimeout(() => {
      refresh()
      observer.observe(target, { attributes: true, attributeFilter: ["data-tooltip", "aria-label"] })
    }, delay)
  }
  const pointer = (event: PointerEvent) => {
    if (event.pointerType === "touch") return
    const target = trigger(event.target)
    if (event.type === "pointerover") {
      if (inside(event.target)) window.clearTimeout(timeout)
      else if (target && target !== trigger(event.relatedTarget)) {
        if (target === active && bubble.matches(":popover-open")) window.clearTimeout(timeout)
        else show(target, 300)
      }
      return
    }
    if (!active || (target !== active && !inside(event.target))) return
    if (inside(event.relatedTarget) || trigger(event.relatedTarget) === active || active.matches(":focus-visible")) return
    window.clearTimeout(timeout)
    if (bubble.matches(":popover-open")) timeout = window.setTimeout(hide, 200)
    else hide()
  }
  const focus = (event: FocusEvent) => {
    const target = trigger(event.target)
    if (event.type === "focusin" && target?.matches(":focus-visible")) show(target, 0)
    else if (event.type === "focusout" && active === target && !target?.matches(":hover") && !bubble.matches(":hover")) hide()
  }
  const key = (event: KeyboardEvent) => {
    if (event.key === "Escape") hide()
  }
  const pointerDown = (event: PointerEvent) => {
    if (inside(event.target)) return
    const target = trigger(event.target)
    if (target && event.pointerType !== "touch" && !target.hasAttribute("popovertarget")) {
      if (active !== target) show(target, 0)
    } else hide()
  }
  const scroll = () => {
    if (active && bubble.matches(":popover-open")) hide()
  }
  document.addEventListener("pointerover", pointer)
  document.addEventListener("pointerout", pointer)
  document.addEventListener("focusin", focus)
  document.addEventListener("focusout", focus)
  document.addEventListener("pointerdown", pointerDown)
  document.addEventListener("keydown", key)
  window.addEventListener("scroll", scroll, true)
  window.addEventListener("resize", hide)
  return hide
}

let installed = false

export function installTooltip() {
  if (installed) return
  installed = true
  const bubble = document.createElement("div")
  bubble.className = "ui-tooltip"
  bubble.setAttribute("popover", "manual")
  bubble.setAttribute("aria-hidden", "true")
  document.body.append(bubble)
  const hide = mountTooltip(bubble)
  document.addEventListener("astro:before-swap", hide)
  document.addEventListener("astro:after-swap", () => document.body.append(bubble))
}
