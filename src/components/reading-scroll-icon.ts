import { svgToIcon } from "morphicons/adapters"
import { createMorph } from "morphicons/dom"

export function mountReadingScrollIcon(button: HTMLButtonElement) {
  const sources = [...button.querySelectorAll<SVGSVGElement>("svg[data-scroll-icon]")]
  if (sources.length < 2) return undefined
  const icons = new Map(sources.map((source) => [source.dataset.scrollIcon, svgToIcon(source.outerHTML)]))
  const glyph = sources[0].cloneNode(false) as SVGSVGElement
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path")
  glyph.removeAttribute("data-scroll-icon")
  glyph.setAttribute("class", "reading-scroll-morph-icon")
  glyph.append(path)
  const morph = createMorph(path, icons.get("down")!, { reducedMotion: "never" })
  sources.forEach((source) => source.remove())
  button.querySelector(".reading-scroll-icon")?.append(glyph)
  return {
    show(atTop: boolean) {
      morph.morphTo(icons.get(atTop ? "down" : "up")!)
    },
    dispose() {
      morph.destroy()
      glyph.remove()
    }
  }
}
