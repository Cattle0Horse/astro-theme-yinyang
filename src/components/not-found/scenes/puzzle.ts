import { signal } from "../../../lib/client/runtime/signals"
import { attachSceneMotion, createScene, type SceneProps } from "../scene"
import type { Point, Pose } from "../scene-runtime"
import styles from "./puzzle.css?inline"

const markup = `
  <div class="nf-puzzle-stage">
    <button type="button" class="nf-art nf-play nf-reference-play" aria-label="拖回数字零，或点击拼好，再次点击取出" aria-pressed="false">
      <svg class="nf-reference-art" aria-hidden="true" viewBox="0 0 400 245">
        <text class="nf-fill" x="40" y="145" font-size="120" font-weight="600">4</text>
        <text class="nf-fill" x="270" y="145" font-size="120" font-weight="600">4</text>
        <rect x="157" y="54" width="86" height="99" rx="9" class="nf-puzzle-slot nf-soft" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="4 6" />
        <path class="nf-line nf-accent-stroke" d="M235 199q-37-5-33-32m-7 9 7-9 6 10" opacity=".5" />
        <g class="nf-piece-idle">
          <g class="nf-piece" aria-label="拖动放回数字零">
            <rect x="218" y="141" width="86" height="99" rx="9" class="nf-paper" stroke="var(--accent)" stroke-width="2" />
            <text x="261" y="216" text-anchor="middle" font-size="84" font-weight="600" class="nf-fill-accent">0</text>
            <circle cx="290" cy="155" r="2" class="nf-fill-accent" />
            <circle cx="290" cy="163" r="2" class="nf-fill-accent" />
          </g>
        </g>
      </svg>
    </button>
    <p role="status" class="nf-puzzle-status"></p>
  </div>
  <a class="nf-puzzle-home" data-nf-home>⌂ 回到完整的一页</a>
`

export default function mountPuzzle(host: HTMLElement, { home, scope }: SceneProps) {
  const section = createScene(host, { name: "puzzle", title: "少了一块拼图", styles, html: markup })
  const play = section.querySelector<HTMLButtonElement>(".nf-play")!
  const svg = section.querySelector<SVGSVGElement>("svg")!
  const piece = section.querySelector<SVGGElement>(".nf-piece")!
  const status = section.querySelector<HTMLParagraphElement>(".nf-puzzle-status")!
  section.querySelector<HTMLAnchorElement>("[data-nf-home]")!.href = home

  const tools = attachSceneMotion(svg, scope)
  const message = signal("")
  const dragging = signal(false)
  const active = signal(false)
  const nearSlot = signal(false)

  scope.effect(() => {
    play.classList.toggle("nf-dragging", dragging.value)
    play.classList.toggle("nf-complete", active.value)
    play.classList.toggle("nf-near-slot", nearSlot.value)
    play.setAttribute("aria-pressed", String(active.value))
    status.textContent = message.value
  })

  let solved = false
  let cancelSnap: (() => void) | null = null
  let base: Pose

  function pose() {
    const matrix = new DOMMatrix(getComputedStyle(piece).transform)
    return { x: matrix.e, y: matrix.f, angle: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI }
  }

  function writePose(value: Pose) {
    piece.style.transform = "translate(" + value.x + "px," + value.y + "px) rotate(" + value.angle + "deg)"
  }

  function place(on: boolean, releaseVelocity?: Point) {
    if (cancelSnap) cancelSnap()
    solved = on
    active.value = on
    nearSlot.value = false
    const target = { x: on ? -61 : 0, y: on ? -87 : 0, angle: 0 }
    const speed = releaseVelocity || { x: 0, y: 0 }
    cancelSnap = tools.springTo(
      pose(),
      writePose,
      target,
      {
        stiffness: on ? 0.18 : 0.22,
        damping: on ? 0.6 : 0.64,
        velocity: { x: (speed.x || 0) * 16.67, y: (speed.y || 0) * 16.67, angle: 0 },
        threshold: 0.12,
        speedThreshold: 0.02
      },
      () => {
        cancelSnap = null
      }
    )
    if (on) {
      tools.emit(200, 102, 18)
      tools.animate(play, [{ scale: "1" }, { scale: "1.035 .965", offset: 0.25 }, { scale: ".985 1.02", offset: 0.6 }, { scale: "1" }], { duration: 650, easing: "ease-out" })
    }
    message.value = on ? "拼好了，还是 404" : "就差这最后一块"
  }

  tools.drag(
    piece,
    () => {
      base = pose()
      if (cancelSnap) cancelSnap()
      writePose(base)
      dragging.value = true
    },
    (p, origin) => {
      const x = base.x + p.x - origin.x
      const y = base.y + p.y - origin.y
      piece.style.transform = "translate(" + x + "px," + y + "px) rotate(" + Math.max(-8, Math.min(8, (p.x - origin.x) / 15)) + "deg)"
      nearSlot.value = Math.hypot(x + 61, y + 87) < 48
    },
    (p, origin, moved, cancelled, releaseVelocity) => {
      dragging.value = false
      if (!moved && !cancelled) return
      place(cancelled ? solved : Math.hypot(base.x + p.x - origin.x + 61, base.y + p.y - origin.y + 87) < 55, releaseVelocity)
    }
  )

  scope.on(play, "click", (event) => {
    if (!tools.canActivate(event)) return
    place(!solved)
  })
}
