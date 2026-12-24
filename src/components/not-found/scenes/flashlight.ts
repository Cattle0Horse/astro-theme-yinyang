import { signal } from "../../../lib/client/runtime/signals"
import { attachSceneMotion, createScene, type SceneProps } from "../scene"
import type { Point } from "../scene-runtime"
import styles from "./flashlight.css?inline"

const markup = `
  <div class="nf-flashlight-stage">
    <button type="button" class="nf-art nf-play nf-reference-play" aria-label="移动光圈寻找小幽灵，点击抓住或放开；方向键移动光圈" aria-pressed="false">
      <svg class="nf-reference-art" aria-hidden="true" viewBox="0 0 400 245">
        <defs>
          <clipPath id="spotclip">
            <circle class="nf-spot nf-spot-clip" cx="199" cy="123" r="65" />
          </clipPath>
        </defs>
        <text x="22" y="182" font-size="155" font-weight="600" class="nf-soft">404</text>
        <circle class="nf-spot nf-spot-glow nf-soft" cx="199" cy="123" r="65" />
        <g clip-path="url(#spotclip)">
          <text x="22" y="182" font-size="155" font-weight="600" class="nf-fill-accent">404</text>
          <path class="nf-paper" d="M184 96q0-25 22-25t22 25v55l-11-8-11 8-11-8-11 8z" />
          <ellipse class="nf-fill nf-ghost-eye" cx="199" cy="105" rx="3" ry="5" />
          <ellipse class="nf-fill nf-ghost-eye" cx="214" cy="105" rx="3" ry="5" />
        </g>
        <circle class="nf-spot nf-spot-ring" cx="199" cy="123" r="65" fill="none" stroke="var(--accent)" stroke-width="1" opacity=".35" />
        <path class="nf-line nf-border-stroke" d="M77 28h9m-4.5-4.5v9m246 161h9m-4.5-4.5v9" />
      </svg>
    </button>
    <p role="status" class="nf-flashlight-status"></p>
  </div>
  <a class="nf-flashlight-home" data-nf-home>⌂ 出口在这里</a>
`

export default function mountFlashlight(host: HTMLElement, { home, scope }: SceneProps) {
  const section = createScene(host, { name: "flashlight", title: "用光找一找", styles, html: markup })
  const play = section.querySelector<HTMLButtonElement>(".nf-play")!
  const svg = section.querySelector<SVGSVGElement>("svg")!
  const status = section.querySelector<HTMLParagraphElement>(".nf-flashlight-status")!
  const spots = [...section.querySelectorAll<SVGCircleElement>(".nf-spot")]
  section.querySelector<HTMLAnchorElement>("[data-nf-home]")!.href = home

  const tools = attachSceneMotion(svg, scope)
  const message = signal("")
  const active = signal(false)

  scope.effect(() => {
    play.setAttribute("aria-pressed", String(active.value))
    status.textContent = message.value
  })

  let x = 199
  let y = 123
  let targetX = x
  let targetY = y
  let pinned = false
  let frame = 0
  let last = 0
  let ignoreClickUntil = 0

  function draw() {
    for (const circle of spots) {
      circle.setAttribute("cx", String(x))
      circle.setAttribute("cy", String(y))
    }
    const anchor = tools.svg.createSVGPoint()
    anchor.x = x
    anchor.y = y + 65
    const screen = anchor.matrixTransform(tools.svg.getScreenCTM() ?? undefined)
    status.style.left = Math.max(16, Math.min(window.innerWidth - 236, screen.x - 110)) + "px"
    status.style.top = Math.max(16, Math.min(window.innerHeight - 70, screen.y + 8)) + "px"
  }

  function tick(time: number) {
    frame = 0
    const delta = last ? Math.min(3, (time - last) / 16.67) : 1
    last = time
    const factor = 1 - Math.pow(0.82, delta)
    x += (targetX - x) * factor
    y += (targetY - y) * factor
    draw()
    if (Math.abs(targetX - x) + Math.abs(targetY - y) > 0.1) request()
  }

  function request() {
    if (!frame && !document.hidden) frame = tools.requestAnimationFrame(tick)
  }

  function shine(p: Point) {
    if (pinned) return
    targetX = p.x
    targetY = p.y
    request()
  }

  function toggleGhost() {
    pinned = !pinned
    active.value = pinned
    if (pinned) {
      targetX = 206
      targetY = 105
      tools.emit(206, 103, 9)
    }
    message.value = pinned ? "找到一只幽灵，页面还没找到" : "放开它，继续找一找"
    request()
  }

  tools.listen(document, "pointermove", (event) => {
    shine(tools.point(event))
  })
  tools.drag(
    document,
    (p, event) => {
      if (event.target instanceof Element && event.target.closest("header, a, button, input, textarea, select, summary")) return false
      shine(p)
    },
    shine,
    (_p, _origin, moved) => {
      if (moved) ignoreClickUntil = performance.now() + 400
    }
  )

  scope.on(play, "click", (event) => {
    if (!tools.canActivate(event)) return
    event.stopPropagation()
    toggleGhost()
  })
  tools.listen(document, "click", (event) => {
    if (
      event.defaultPrevented ||
      performance.now() < ignoreClickUntil ||
      event.button !== 0 ||
      (event.target instanceof Element && (play.contains(event.target) || event.target.closest("header, a, button, input, textarea, select, summary")))
    )
      return
    toggleGhost()
  })
  tools.listen(play, "keydown", (event) => {
    const directions: Record<string, readonly [number, number]> = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }
    const delta = directions[event.key]
    if (!delta) return
    event.preventDefault()
    pinned = false
    active.value = false
    shine({ x: targetX + delta[0], y: targetY + delta[1] })
  })
  tools.listen(document, "visibilitychange", () => {
    tools.cancelAnimationFrame(frame)
    frame = 0
    last = 0
    if (!document.hidden) request()
  })
}
