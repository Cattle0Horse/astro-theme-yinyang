import { navigate } from "astro:transitions/client"
import { signal } from "../../../lib/client/runtime/signals"
import { attachSceneMotion, createScene, type SceneProps } from "../scene"
import type { Point } from "../scene-runtime"
import styles from "./draw-home.css?inline"

const markup = `
  <div class="nf-art nf-drawing-field">
    <button class="nf-draw-home-reset" type="button" aria-label="清空路线，重新画" title="重画">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M4 10a8 8 0 1 1 .8 7.5" />
        <path d="M4 4v6h6" />
      </svg>
    </button>
    <svg class="nf-drawing-canvas" viewBox="0 0 640 360" role="group" aria-label="从任意位置画到小屋，重新下笔即可重画">
      <text x="320" y="234" class="nf-digits nf-ghost" aria-hidden="true">404</text>
      <path d="M95 85C155 85 166 238 300 205S425 200 527 272" class="nf-guide nf-line nf-muted" stroke-dasharray="3 8" />
      <path class="nf-drawn-path nf-line nf-accent" />
      <a class="nf-draw-home-house" data-nf-home aria-label="沿虚线回家，抵达后返回首页">
        <rect x="484" y="220" width="86" height="94" fill="transparent" />
        <g class="nf-house">
          <path d="M503 282v-30l24-21 24 21v30z" class="nf-paper nf-line" />
          <path d="M520 282v-19h14v19" class="nf-line nf-accent" />
          <rect x="536" y="250" width="7" height="7" class="nf-house-window nf-soft" />
        </g>
        <text x="527" y="305" class="nf-small nf-fill-accent">回家 ↗</text>
      </a>
      <circle class="nf-ball nf-fill-accent" cx="95" cy="85" r="9" role="button" tabindex="0" aria-label="重新画一条路" />
    </svg>
  </div>
  <p role="status" class="nf-draw-home-status"></p>
`

export default function mountDrawHome(host: HTMLElement, { home, scope }: SceneProps) {
  const section = createScene(host, { name: "draw-home", title: "画一条回家的路", styles, html: markup })
  const field = section.querySelector<HTMLDivElement>(".nf-drawing-field")!
  const resetButton = section.querySelector<HTMLButtonElement>(".nf-draw-home-reset")!
  const svg = section.querySelector<SVGSVGElement>(".nf-drawing-canvas")!
  const guide = section.querySelector<SVGPathElement>(".nf-guide")!
  const path = section.querySelector<SVGPathElement>(".nf-drawn-path")!
  const house = section.querySelector<SVGAElement>(".nf-draw-home-house")!
  const ball = section.querySelector<SVGCircleElement>(".nf-ball")!
  const status = section.querySelector<HTMLParagraphElement>(".nf-draw-home-status")!
  house.setAttribute("href", home)

  const tools = attachSceneMotion(svg, scope)
  const message = signal("")
  const running = signal(false)
  const arrived = signal(false)

  scope.effect(() => {
    field.classList.toggle("nf-running", running.value)
    field.classList.toggle("nf-complete", arrived.value)
    if (running.value) house.setAttribute("aria-busy", "true")
    else house.removeAttribute("aria-busy")
    status.textContent = message.value
  })

  let drawing = false
  let route: Point[] = []
  let frame = 0
  let homeTimer = 0
  let cancelReset: (() => void) | null = null
  let screenMatrix = svg.getScreenCTM()
  let viewport = { width: innerWidth, height: innerHeight }

  function measureStatus() {
    screenMatrix = svg.getScreenCTM()
    viewport = { width: innerWidth, height: innerHeight }
    positionStatus()
  }

  function positionStatus() {
    if (!screenMatrix) return
    const screen = new DOMPoint(Number(ball.getAttribute("cx")), Number(ball.getAttribute("cy"))).matrixTransform(screenMatrix)
    const width = Math.min(220, viewport.width - 32)
    const x = Math.max(16, Math.min(viewport.width - width - 16, screen.x + 16))
    const y = Math.max(16, Math.min(viewport.height - 75, screen.y - 48))
    status.style.transform = `translate(${x}px, ${y}px)`
  }

  function notify(text: string) {
    message.value = text
    if (text) measureStatus()
  }

  function moveBall(p: Point) {
    ball.setAttribute("cx", String(p.x))
    ball.setAttribute("cy", String(p.y))
    positionStatus()
  }

  function resetRoute(options?: { instant: boolean }) {
    tools.cancelAnimationFrame(frame)
    tools.clearTimeout(homeTimer)
    if (cancelReset) cancelReset()
    drawing = false
    route = []
    path.setAttribute("d", "")
    const start = { x: 95, y: 85 }
    const current = { x: Number(ball.getAttribute("cx")) || start.x, y: Number(ball.getAttribute("cy")) || start.y }
    if (options?.instant) moveBall(start)
    else {
      cancelReset = tools.springTo(current, moveBall, start, { stiffness: 0.22, damping: 0.58, threshold: 0.12, speedThreshold: 0.02 }, () => {
        cancelReset = null
      })
    }
    running.value = false
    arrived.value = false
    notify("")
  }

  function addPoint(p: Point) {
    const last = route.at(-1)
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) < 3) return
    route.push(p)
    path.setAttribute("d", (path.getAttribute("d") ?? "") + "L" + p.x + " " + p.y)
  }

  function run() {
    if (route.length < 2) {
      notify("先画一条路，小球才知道怎么走")
      return
    }
    running.value = true
    arrived.value = false
    const length = path.getTotalLength()
    const duration = Math.max(900, Math.min(3500, length * 3))
    let began: number | null = null
    notify("沿着你画的路，出发啦")

    function tick(time: number) {
      if (began === null) began = time
      const progress = Math.min(1, (time - began) / duration)
      const p = path.getPointAtLength(length * progress)
      moveBall(p)
      if (progress < 1) frame = tools.requestAnimationFrame(tick)
      else {
        const hit = p.x >= 495 && p.x <= 559 && p.y >= 223 && p.y <= 290
        arrived.value = hit
        if (hit) {
          notify("到家了，正在返回首页")
          homeTimer = tools.setTimeout(() => {
            void navigate(home)
          }, 220)
        } else {
          running.value = false
          notify("还没到家，再画近一些吧")
        }
      }
    }

    frame = tools.requestAnimationFrame(tick)
  }

  tools.listen(window, "resize", measureStatus)
  tools.listen(window, "scroll", measureStatus)

  tools.drag(
    document,
    (p, event) => {
      if (event.target instanceof Element && event.target.closest("header, a, button, input, textarea, select, summary, [role='button'], [contenteditable]")) return false
      resetRoute({ instant: true })
      drawing = true
      route = [p]
      moveBall(p)
      path.setAttribute("d", "M" + p.x + " " + p.y)
    },
    (p) => {
      if (!drawing) return
      addPoint(p)
    },
    (p, _origin, moved, cancelled) => {
      if (!drawing) return
      drawing = false
      if (cancelled) resetRoute()
      else if (moved) {
        addPoint(p)
        run()
      }
    }
  )

  tools.listen(house, "click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    resetRoute({ instant: true })
    path.setAttribute("d", guide.getAttribute("d") ?? "")
    const length = guide.getTotalLength()
    route = [guide.getPointAtLength(0), guide.getPointAtLength(length)]
    run()
  })

  scope.on(resetButton, "click", () => resetRoute())
  scope.on(ball, "click", () => resetRoute())
  scope.on(ball, "keydown", (event) => {
    const keyEvent = event as KeyboardEvent
    if (keyEvent.key === "Enter" || keyEvent.key === " ") {
      keyEvent.preventDefault()
      resetRoute()
    }
  })
}
