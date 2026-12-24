import { signal } from "../../../lib/client/runtime/signals"
import { attachSceneMotion, createScene, type SceneProps } from "../scene"
import type { Pose } from "../scene-runtime"
import styles from "./cat.css?inline"

const markup = `
  <div class="nf-cat-stage">
    <button type="button" class="nf-art nf-play nf-reference-play" aria-label="拨动中间的零，或点击让猫爪推一下" aria-pressed="false">
      <svg class="nf-reference-art" aria-hidden="true" viewBox="0 0 400 245">
        <text class="nf-fill nf-reference-digit" x="27" y="179">4</text>
        <text class="nf-fill nf-reference-digit" x="283" y="179">4</text>
        <ellipse class="nf-cat-shadow nf-soft" cx="200" cy="214" rx="43" ry="4" />
        <g class="nf-cat-zero">
          <circle cx="200" cy="134" r="48" class="nf-soft" />
          <circle cx="200" cy="134" r="33" fill="none" stroke="var(--accent)" stroke-width="11" />
        </g>
        <path class="nf-line nf-border-stroke" d="M30 210h340" />
        <g class="nf-cat-paw">
          <path class="nf-soft" d="M294 20q-14 26-41 48l-17 23q-10 20 7 24 18 1 27-10l28-24q31-18 34-46z" />
          <path class="nf-line nf-accent-stroke" d="M294 20q-14 26-41 48l-17 23q-10 20 7 24 18 1 27-10l28-24q31-18 34-46" />
          <path class="nf-line nf-accent-stroke" d="m243 93-5 12m16-15-4 13m17-19-6 12" />
        </g>
        <path class="nf-line nf-border-stroke" d="m90 43 5-12m-24 23-10-4m37 2 9-6" />
      </svg>
    </button>
    <p role="status" class="nf-cat-status"></p>
  </div>
  <a class="nf-cat-home" data-nf-home>⌂ 趁猫没注意，回家</a>
`

export default function mountCat(host: HTMLElement, { home, scope }: SceneProps) {
  const section = createScene(host, { name: "cat", title: "是猫干的", styles, html: markup })
  const play = section.querySelector<HTMLButtonElement>(".nf-play")!
  const svg = section.querySelector<SVGSVGElement>("svg")!
  const zero = section.querySelector<SVGGElement>(".nf-cat-zero")!
  const paw = section.querySelector<SVGGElement>(".nf-cat-paw")!
  const status = section.querySelector<HTMLParagraphElement>(".nf-cat-status")!
  section.querySelector<HTMLAnchorElement>("[data-nf-home]")!.href = home

  const tools = attachSceneMotion(svg, scope)
  const message = signal("")
  const dragging = signal(false)
  const active = signal(false)

  scope.effect(() => {
    play.classList.toggle("nf-dragging", dragging.value)
    play.classList.toggle("nf-pushed", active.value)
    play.setAttribute("aria-pressed", String(active.value))
    status.textContent = message.value
  })

  let moved = false
  let cancelRoll: (() => void) | undefined
  let base: Pose

  function pose() {
    const matrix = new DOMMatrix(getComputedStyle(zero).transform)
    return { x: matrix.e, y: matrix.f, angle: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI }
  }

  function transform(p: Pose) {
    return "translate(" + p.x + "px," + p.y + "px) rotate(" + p.angle + "deg)"
  }

  function roll(on: boolean, velocity: number) {
    const from = pose()
    if (cancelRoll) cancelRoll()
    moved = on
    active.value = on
    const to = { x: on ? 88 : 0, y: on ? 50 : 0, angle: on ? 34 : 0 }
    zero.style.transform = transform(to)
    cancelRoll = tools.animate(
      zero,
      [
        { transform: transform(from) },
        { transform: "translate(" + (to.x + velocity * 12) + "px," + (to.y - 14) + "px) rotate(" + (on ? 40 : -8) + "deg)", offset: 0.65 },
        { transform: transform(to) }
      ],
      { duration: 900, easing: "cubic-bezier(.2,.7,.25,1)", fill: "both" }
    )
    tools.animate(paw, [{ translate: "0 0" }, { translate: "-14px 13px", offset: 0.35 }, { translate: "0 0" }], { duration: 520, easing: "ease-out" })
    if (on) tools.emit(259, 148, 8)
    message.value = on ? "它推了，还装作没看见" : "把零悄悄放回来了"
  }

  scope.on(play, "click", (event) => {
    if (!tools.canActivate(event)) return
    roll(!moved, 0)
  })

  tools.drag(
    zero,
    () => {
      base = pose()
      if (cancelRoll) cancelRoll()
      zero.style.transform = transform(base)
      dragging.value = true
    },
    (p, origin) => {
      zero.style.transform = transform({ x: base.x + p.x - origin.x, y: base.y + (p.y - origin.y) * 0.5, angle: base.angle + (p.x - origin.x) * 0.6 })
    },
    (p, origin, dragged, cancelled, velocity) => {
      dragging.value = false
      if (cancelled) {
        roll(moved, 0)
        return
      }
      if (!dragged) return
      roll(base.x + p.x - origin.x + velocity.x * 80 > 15, velocity.x)
    }
  )
}
