import type { Morph } from "morphicons/dom"

// Keep the strokes on the same grid: a list, a paragraph above two rows, and full text.
export const viewPaths = {
  list: "M3 5h.1 M3 12h.1 M3 19h.1 M8 5h13 M8 12h13 M8 19h13",
  mixed: "M3 4h18 M3 9h10 M3 14h.1 M8 14h13 M3 19h.1 M8 19h13",
  text: "M3 4h18 M3 9h18 M3 14h18 M3 19h11",
  down: "M6 9l6 6 6-6",
  right: "M9 6l6 6-6 6"
}

export function createViewIcons(signal: AbortSignal) {
  const animations = new Map<HTMLButtonElement, Morph>()
  let start: typeof import("morphicons/dom").createMorph | undefined
  void import("morphicons/dom")
    .then(({ createMorph }) => {
      start = createMorph
    })
    .catch(() => undefined)

  signal.addEventListener(
    "abort",
    () => {
      for (const animation of animations.values()) animation.destroy()
      animations.clear()
    },
    { once: true }
  )

  return (button: HTMLButtonElement, icon: keyof typeof viewPaths, animate: boolean) => {
    const target = viewPaths[icon]
    let animation = animations.get(button)
    if (!animation) {
      const path = button.querySelector("path")!
      const from = path.getAttribute("d")!
      if (from === target) return
      if (!animate || !start) {
        path.setAttribute("d", target)
        return
      }
      animation = start(path, from, { reducedMotion: "never" })
      animations.set(button, animation)
    }
    if (animate) animation.morphTo(target)
    else animation.set(target)
  }
}
