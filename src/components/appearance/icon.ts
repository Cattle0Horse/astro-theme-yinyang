import { appearanceIcons } from "virtual:yinyang-morph-icons"
import { createMorph } from "morphicons/dom"
import type { ColorMode } from "../../lib/client/appearance/store"

export function mountAppearanceIcon(button: HTMLButtonElement, initialMode: ColorMode) {
  const ns = "http://www.w3.org/2000/svg"
  const svg = document.createElementNS(ns, "svg")
  svg.setAttribute("class", "appearance-morph-icon")
  svg.setAttribute("viewBox", "0 0 24 24")
  svg.setAttribute("fill", "none")
  svg.setAttribute("stroke", "currentColor")
  svg.setAttribute("stroke-width", "2")
  svg.setAttribute("stroke-linecap", "round")
  svg.setAttribute("stroke-linejoin", "round")
  svg.setAttribute("aria-hidden", "true")
  const path = document.createElementNS(ns, "path")
  svg.append(path)
  const animation = createMorph(path, appearanceIcons[initialMode], { reducedMotion: "never" })
  for (const stale of button.querySelectorAll(".appearance-morph-icon")) stale.remove()
  button.append(svg)
  button.dataset.morphIcon = ""
  return {
    animate(mode: ColorMode) {
      animation.morphTo(appearanceIcons[mode])
    },
    destroy() {
      animation.destroy()
      svg.remove()
      delete button.dataset.morphIcon
    }
  }
}
