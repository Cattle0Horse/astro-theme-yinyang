import { copyIcons } from "virtual:yinyang-morph-icons"
import { createMorph } from "morphicons/dom"

export type CopyIconState = "pending" | "success" | "error"

const spinDuration = 800

function createMorphSvg(className: string) {
  const ns = "http://www.w3.org/2000/svg"
  const svg = document.createElementNS(ns, "svg")
  svg.setAttribute("class", className)
  svg.setAttribute("viewBox", "0 0 24 24")
  svg.setAttribute("fill", "none")
  svg.setAttribute("stroke", "currentColor")
  svg.setAttribute("stroke-width", "2")
  svg.setAttribute("stroke-linecap", "round")
  svg.setAttribute("stroke-linejoin", "round")
  svg.setAttribute("aria-hidden", "true")
  const path = document.createElementNS(ns, "path")
  svg.append(path)
  return { svg, path }
}

export function mountCopyIcon(button: HTMLButtonElement) {
  const feedback = button.querySelector(".copy-feedback")
  if (!feedback) return

  const { svg: glyph, path } = createMorphSvg("copy-morph")
  const morph = createMorph(path, copyIcons.idle, { reducedMotion: "never" })
  feedback.append(glyph)
  feedback.setAttribute("data-copy-morph", "")

  let spinTimer = 0
  let rotation: Animation | undefined

  return {
    show(state: CopyIconState | undefined) {
      window.clearTimeout(spinTimer)
      if (state && state !== "pending" && rotation) {
        const elapsed = Number(rotation.currentTime)
        const angle = ((elapsed % spinDuration) / spinDuration) * 360
        rotation.cancel()
        rotation = glyph.animate({ rotate: [angle + "deg", "360deg"] }, { duration: 230, easing: "ease-out" })
      }
      morph.morphTo(copyIcons[state ?? "idle"])
      if (state === "pending") {
        rotation?.cancel()
        rotation = undefined
        spinTimer = window.setTimeout(() => {
          rotation = glyph.animate({ rotate: ["0deg", "360deg"] }, { duration: spinDuration, iterations: Infinity })
        }, 420)
      }
    },
    dispose() {
      window.clearTimeout(spinTimer)
      rotation?.cancel()
      morph.destroy()
      glyph.remove()
      feedback.removeAttribute("data-copy-morph")
    }
  }
}
