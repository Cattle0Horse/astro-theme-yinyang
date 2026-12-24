import { scrollIcons } from "virtual:yinyang-morph-icons"
import { createMorph } from "morphicons/dom"

export function mountReadingScrollIcon(button: HTMLButtonElement) {
  const sources = [...button.querySelectorAll<SVGSVGElement>("svg[data-scroll-icon]")]
  if (sources.length < 2) return undefined
  const ns = "http://www.w3.org/2000/svg"
  const glyph = document.createElementNS(ns, "svg")
  glyph.setAttribute("class", "reading-scroll-morph-icon")
  glyph.setAttribute("viewBox", "0 0 24 24")
  glyph.setAttribute("fill", "none")
  glyph.setAttribute("stroke", "currentColor")
  glyph.setAttribute("stroke-width", "2")
  glyph.setAttribute("stroke-linecap", "round")
  glyph.setAttribute("stroke-linejoin", "round")
  glyph.setAttribute("aria-hidden", "true")
  const path = document.createElementNS(ns, "path")
  glyph.append(path)
  const morph = createMorph(path, scrollIcons.down, { reducedMotion: "never" })
  sources.forEach((source) => source.remove())
  button.querySelector(".reading-scroll-icon")?.append(glyph)
  return {
    show(atTop: boolean) {
      morph.morphTo(atTop ? scrollIcons.down : scrollIcons.up)
    },
    dispose() {
      morph.destroy()
      glyph.remove()
    }
  }
}
