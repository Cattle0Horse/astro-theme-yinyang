import { svgToIcon } from "morphicons/adapters"
import { createMorph } from "morphicons/dom"
import type { ColorMode } from "../lib/appearance"

export function mountAppearanceIcon(button: HTMLButtonElement, initialMode: ColorMode) {
  const sources = [...button.querySelectorAll<SVGSVGElement>("svg[data-mode-icon]")]
  const icons = new Map(sources.map((source) => [source.dataset.modeIcon, svgToIcon(source.outerHTML)]))
  const svg = sources[0].cloneNode(false) as SVGSVGElement
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path")
  svg.removeAttribute("data-mode-icon")
  svg.setAttribute("class", "appearance-morph-icon")
  svg.append(path)
  const animation = createMorph(path, icons.get(initialMode)!, { reducedMotion: "never" })
  button.append(svg)
  button.dataset.morphIcon = ""
  return {
    animate(mode: ColorMode) {
      animation.morphTo(icons.get(mode)!)
    },
    destroy() {
      animation.destroy()
      svg.remove()
      delete button.dataset.morphIcon
    }
  }
}
