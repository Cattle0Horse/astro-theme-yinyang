import { svgToIcon } from "morphicons/adapters"
import { createMorph } from "morphicons/dom"
import type { CopyState } from "../../lib/copy-state"

const spinDuration = 800

export function mountCopyIcon(button: HTMLButtonElement) {
  const feedback = button.querySelector(".copy-feedback")
  const idle = feedback?.querySelector<SVGSVGElement>(".copy-idle")
  const pending = feedback?.querySelector(".copy-pending")
  const success = feedback?.querySelector(".copy-success")
  const error = feedback?.querySelector(".copy-error")
  if (!feedback || !idle || !pending || !success || !error) return

  const icons = {
    idle: svgToIcon(idle.outerHTML),
    pending: svgToIcon(pending.outerHTML),
    success: svgToIcon(success.outerHTML),
    error: svgToIcon(error.outerHTML)
  }
  const glyph = idle.cloneNode(false) as SVGSVGElement
  glyph.setAttribute("class", "copy-morph")
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path")
  glyph.append(path)
  const morph = createMorph(path, icons.idle, { reducedMotion: "never" })
  feedback.append(glyph)
  feedback.setAttribute("data-copy-morph", "")

  let spinTimer = 0
  let rotation: Animation | undefined

  return {
    show(state: CopyState | undefined) {
      window.clearTimeout(spinTimer)
      if (state && state !== "pending" && rotation) {
        const elapsed = Number(rotation.currentTime)
        const angle = ((elapsed % spinDuration) / spinDuration) * 360
        rotation.cancel()
        rotation = glyph.animate({ rotate: [angle + "deg", "360deg"] }, { duration: 230, easing: "ease-out" })
      }
      morph.morphTo(icons[state ?? "idle"])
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
