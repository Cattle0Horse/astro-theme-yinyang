import type { TransitionBeforeSwapEvent } from "astro:transitions/client"
import type { FontSize } from "../lib/client/appearance"
import { createSoftDrag } from "../lib/client/soft-drag"
import { createFontPreviewLayout } from "./font-preview-layout"

interface SizeDrag {
  slider: HTMLInputElement
  pointerId: number | null
  startX: number
  startSize: number
  committedSize: FontSize
  targetSize: number
  trackLeft: number
  trackSpan: number
  moved: boolean
  frame: number
}

const modes = [
  { id: "light", label: "浅色" },
  { id: "dark", label: "深色" },
  { id: "system", label: "跟随系统" }
] as const

const controllerKey = Symbol.for("yinyang.appearance-controls")

interface AppearanceController {
  dispose: () => void
}

function placeMenu(trigger: HTMLButtonElement) {
  const menu = document.getElementById(trigger.getAttribute("popovertarget") ?? "")
  if (!menu) return
  const bounds = trigger.getBoundingClientRect()
  menu.style.setProperty("--menu-left", bounds.left + "px")
  menu.style.setProperty("--menu-top", bounds.bottom + 6 + "px")
  menu.style.setProperty("--menu-anchor-top", bounds.top + "px")
  menu.style.setProperty("--menu-anchor-center", bounds.left + bounds.width / 2 + "px")
}

function focusMenu(menu: HTMLElement, newState: string) {
  if (newState !== "open") return
  const top = Number.parseFloat(menu.style.getPropertyValue("--menu-top"))
  const anchorTop = Number.parseFloat(menu.style.getPropertyValue("--menu-anchor-top"))
  const anchorCenter = Number.parseFloat(menu.style.getPropertyValue("--menu-anchor-center"))
  const height = menu.offsetHeight
  const above = anchorTop - 6 - height
  const limit = Math.max(8, innerHeight - height - 8)
  if (Number.isFinite(top) && Number.isFinite(above)) {
    const flipped = top > limit && above >= 8
    const aligned = flipped ? above : top
    menu.style.setProperty("--menu-top", Math.min(limit, Math.max(8, aligned)) + "px")
    menu.style.setProperty("--menu-origin-y", flipped ? "bottom" : "top")
    menu.style.setProperty("--menu-open-y", flipped ? "4px" : "-4px")
  }
  if (Number.isFinite(anchorCenter)) {
    const menuLeft = menu.getBoundingClientRect().left
    const originX = Math.max(12, Math.min(menu.offsetWidth - 12, anchorCenter - menuLeft))
    menu.style.setProperty("--menu-origin-x", originX + "px")
  }
  menu.querySelector<HTMLElement>('[aria-pressed="true"], input')?.focus({ preventScroll: true })
}

function previewSize(slider: HTMLInputElement, fontSlider: HTMLElement | null, size: number) {
  const value = String(size)
  const style = document.documentElement.style
  if (slider.value !== value) slider.value = value
  if (style.getPropertyValue("--font-preview") !== value) style.setProperty("--font-preview", value)
  fontSlider?.style.setProperty("--font-ratio", String((size - 14) / 4))
}

function mountAppearance(appearance: HTMLElement) {
  const preferences = window.yinyangAppearance
  const modeButton = appearance.querySelector<HTMLButtonElement>("[data-appearance-mode]")
  const modeDescription = appearance.querySelector("#appearance-mode-description")
  const slider = appearance.querySelector<HTMLInputElement>('input[type="range"]')
  if (!preferences || !modeButton || !modeDescription || !slider) return
  const fontSlider = appearance.querySelector<HTMLElement>(".font-slider")
  const fontThumb = fontSlider?.querySelector<HTMLElement>(".font-thumb") ?? null
  const softDrag = fontThumb ? createSoftDrag(fontThumb, { restSize: 18, baseRadius: 9, maxLeadLag: 1.6, maxTrailLag: 4.2, edgeMax: 2.8, edgeDamp: 42, radiusGain: 0.2 }) : undefined
  const controller = new AbortController()
  const { signal } = controller
  const triggers = appearance.querySelectorAll<HTMLButtonElement>("button[popovertarget]")
  const swatches = appearance.querySelectorAll<HTMLButtonElement>("button[data-swatch]")
  let drag: SizeDrag | null = null
  let previewLayout: ReturnType<typeof createFontPreviewLayout> | undefined
  let mode = preferences.read().mode
  let morph: ReturnType<typeof import("./appearance-icon").mountAppearanceIcon> | undefined
  let loadingMorph = false
  let waitingForReveal = false

  const clearSizeDrag = (settleSoftDrag = false) => {
    const session = drag
    if (!session) return
    drag = null
    const { pointerId, frame } = session
    if (pointerId !== null && slider.hasPointerCapture(pointerId)) slider.releasePointerCapture(pointerId)
    cancelAnimationFrame(frame)
    if (fontSlider) {
      delete fontSlider.dataset.press
      delete fontSlider.dataset.drag
    }
    if (!settleSoftDrag) softDrag?.reset()
    const committed = preferences.read().size
    slider.value = String(committed)
    slider.step = "1"
    fontSlider?.style.setProperty("--font-ratio", String((committed - 14) / 4))
    document.documentElement.style.removeProperty("--font-preview")
    previewLayout?.restore()
  }

  const sync = () => {
    const current = preferences.read()
    if (current.mode !== mode) {
      mode = current.mode
      if (!waitingForReveal) morph?.animate(mode)
    }
    const index = modes.findIndex(({ id }) => id === current.mode)
    const label = modes[index].label
    modeButton.setAttribute("aria-label", "明暗模式：" + label)
    const nextMode = "切换为" + modes[(index + 1) % modes.length].label
    modeDescription.textContent = nextMode
    modeButton.dataset.tooltip = "当前：" + label + "，" + nextMode
    for (const swatch of swatches) swatch.setAttribute("aria-pressed", String(swatch.dataset.swatch === current.palette))
    if (!drag) {
      slider.value = String(current.size)
      fontSlider?.style.setProperty("--font-ratio", String((current.size - 14) / 4))
    }
  }

  const startSizeDrag = ({ pointerId, button, isPrimary, clientX }: PointerEvent) => {
    if (button !== 0 || !isPrimary) return
    const startSize = slider.valueAsNumber
    clearSizeDrag()
    const layout = (previewLayout ??= createFontPreviewLayout())
    layout.prepare()
    const rect = slider.getBoundingClientRect()
    const thumbSize = fontThumb?.offsetWidth || 18
    const trackLeft = rect.left + thumbSize / 2
    const trackSpan = Math.max(1, rect.width - thumbSize)
    drag = { slider, pointerId, startX: clientX, startSize, committedSize: preferences.read().size, targetSize: startSize, trackLeft, trackSpan, moved: false, frame: 0 }
    if (fontSlider) fontSlider.dataset.press = ""
    softDrag?.start(((startSize - 14) / 4) * trackSpan, thumbSize)
    slider.step = "any"
    slider.setPointerCapture(pointerId)
    previewSize(slider, fontSlider, startSize)
  }

  const moveSizeDrag = ({ pointerId, clientX }: PointerEvent) => {
    const session = drag
    if (session?.pointerId !== pointerId) return
    if (!session.moved && Math.abs(clientX - session.startX) < 3) return
    if (!session.moved) {
      session.moved = true
      if (fontSlider) fontSlider.dataset.drag = ""
      previewSize(session.slider, fontSlider, session.targetSize)
    }
    const trackRight = session.trackLeft + session.trackSpan
    const overscroll = clientX < session.trackLeft ? clientX - session.trackLeft : clientX > trackRight ? clientX - trackRight : 0
    softDrag?.move(((session.targetSize - 14) / 4) * session.trackSpan, overscroll)
  }

  const endSizeDrag = ({ pointerId, type }: PointerEvent) => {
    const session = drag
    if (session?.pointerId !== pointerId) return
    session.pointerId = null
    if (fontSlider) {
      delete fontSlider.dataset.press
      delete fontSlider.dataset.drag
    }
    const { slider } = session
    const from = session.moved ? slider.valueAsNumber : session.startSize
    const commit = type === "pointerup"
    const to = commit ? (Math.round(session.targetSize) as FontSize) : session.committedSize
    previewSize(slider, fontSlider, from)
    if (commit) preferences.update({ size: to })
    else softDrag?.reset()
    if (from === to) {
      if (commit) softDrag?.release(((to - 14) / 4) * session.trackSpan)
      clearSizeDrag(commit)
      return
    }

    const releasedAt = performance.now()

    const settle = (now: number) => {
      const progress = Math.max(0, (now - releasedAt) / 140)
      if (progress >= 1) {
        if (commit) softDrag?.release(((to - 14) / 4) * session.trackSpan)
        clearSizeDrag(commit)
        return
      }
      const next = from + (to - from) * (1 - (1 - progress) ** 2)
      previewSize(slider, fontSlider, next)
      softDrag?.move(((next - 14) / 4) * session.trackSpan, 0)
      session.frame = requestAnimationFrame(settle)
    }

    session.frame = requestAnimationFrame(settle)
  }

  const switchMode = (event: MouseEvent) => {
    if (!morph && !loadingMorph) {
      loadingMorph = true
      void import("./appearance-icon")
        .then(({ mountAppearanceIcon }) => {
          if (signal.aborted) return
          morph = mountAppearanceIcon(modeButton, mode)
        })
        .catch(() => undefined)
        .finally(() => {
          loadingMorph = false
        })
    }
    const index = modes.findIndex(({ id }) => id === mode)
    const nextMode = modes[(index + 1) % modes.length]
    const root = document.documentElement
    const resolved = nextMode.id === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : nextMode.id
    if (!document.startViewTransition || root.dataset.theme === resolved || root.classList.contains("theme-revealing")) {
      preferences.update({ mode: nextMode.id })
      return
    }
    let { clientX: x, clientY: y } = event
    if (!event.detail) {
      const bounds = modeButton.getBoundingClientRect()
      x = bounds.x + bounds.width / 2
      y = bounds.y + bounds.height / 2
    }
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
    waitingForReveal = true
    root.classList.add("theme-revealing")
    const transition = document.startViewTransition(() => {
      preferences.update({ mode: nextMode.id })
    })
    const startIconMotion = () => {
      waitingForReveal = false
      if (!signal.aborted) morph?.animate(mode)
    }
    void transition.ready
      .then(() => {
        root.animate(
          { clipPath: ["circle(0px at " + x + "px " + y + "px)", "circle(" + radius + "px at " + x + "px " + y + "px)"] },
          { duration: 450, easing: "ease-in-out", fill: "both", pseudoElement: "::view-transition-new(root)" }
        )
        startIconMotion()
      })
      .catch(() => {
        transition.skipTransition()
        startIconMotion()
      })
    const cleanup = () => root.classList.remove("theme-revealing")
    void transition.finished.then(cleanup, cleanup)
  }

  modeButton.addEventListener("click", switchMode, { signal })
  for (const trigger of triggers) {
    trigger.addEventListener("click", () => placeMenu(trigger), { signal })
  }
  for (const menu of appearance.querySelectorAll<HTMLElement>("[popover]")) {
    menu.addEventListener("toggle", (event) => focusMenu(menu, (event as ToggleEvent).newState), { signal })
  }
  for (const swatch of swatches) {
    swatch.addEventListener(
      "click",
      () => {
        preferences.update({ palette: swatch.dataset.swatch })
        swatch.closest<HTMLElement>("[popover]")?.hidePopover()
      },
      { signal }
    )
  }
  slider.addEventListener("pointerdown", startSizeDrag, { signal })
  slider.addEventListener("pointermove", moveSizeDrag, { signal })
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    slider.addEventListener(type, endSizeDrag, { signal })
  }
  slider.addEventListener("keydown", () => clearSizeDrag(), { signal })
  slider.addEventListener(
    "input",
    () => {
      const size = slider.valueAsNumber
      if (drag) {
        drag.targetSize = size
        previewSize(slider, fontSlider, drag.moved ? size : drag.startSize)
      } else {
        preferences.update({ size: size as FontSize })
      }
    },
    { signal }
  )
  const unsubscribe = preferences.subscribe(sync)
  sync()
  for (const button of [modeButton, ...triggers]) button.disabled = false

  const beforeSwap = () => {
    waitingForReveal = false
    clearSizeDrag()
    softDrag?.reset()
    previewLayout?.clear()
    for (const menu of appearance.querySelectorAll<HTMLElement>("[popover]")) {
      if (menu.matches(":popover-open")) menu.hidePopover()
    }
  }

  const cleanup = () => {
    controller.abort()
    morph?.destroy()
    softDrag?.destroy()
    unsubscribe()
    clearSizeDrag()
    previewLayout?.clear()
  }

  return { element: appearance, beforeSwap, cleanup }
}

function installAppearanceControls() {
  ;(Reflect.get(document, controllerKey) as AppearanceController | undefined)?.dispose()
  let mounted: ReturnType<typeof mountAppearance>
  const listeners = new AbortController()

  const unmount = () => {
    mounted?.cleanup()
    mounted = undefined
  }

  const syncMount = () => {
    const appearance = document.querySelector<HTMLElement>(".appearance")
    if (!appearance) {
      unmount()
      return
    }
    if (mounted?.element === appearance) return
    unmount()
    mounted = mountAppearance(appearance)
  }

  document.addEventListener(
    "astro:before-swap",
    (event) => {
      if (!mounted) return
      const { newDocument } = event as TransitionBeforeSwapEvent
      const persistId = mounted.element.getAttribute("data-astro-transition-persist")
      const persisted = Boolean(persistId && newDocument.querySelector(`[data-astro-transition-persist="${CSS.escape(persistId)}"]`))
      if (persisted) mounted.beforeSwap()
      else unmount()
    },
    { signal: listeners.signal }
  )
  document.addEventListener("astro:after-swap", syncMount, { signal: listeners.signal })

  const dispose = () => {
    listeners.abort()
    unmount()
    if (Reflect.get(document, controllerKey) === controller) Reflect.deleteProperty(document, controllerKey)
  }

  const controller: AppearanceController = { dispose }
  Reflect.set(document, controllerKey, controller)
  import.meta.hot?.dispose(dispose)
  syncMount()
}

installAppearanceControls()
