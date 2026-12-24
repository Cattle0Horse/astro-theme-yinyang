import { signal } from "../../../lib/client/runtime/signals"
import { attachSceneMotion, createScene, type SceneProps } from "../scene"
import type { Pose } from "../scene-runtime"
import styles from "./receipt.css?inline"

const markup = `
  <div class="nf-receipt-stage">
    <button type="button" class="nf-art nf-play nf-reference-play" aria-label="下拉撕走小票，或点击重新打印" aria-busy="false">
      <svg class="nf-reference-art" aria-hidden="true" viewBox="0 0 400 245">
        <rect x="99" y="20" width="202" height="27" rx="8" class="nf-soft" />
        <rect x="110" y="33" width="180" height="4" rx="2" class="nf-fill" opacity=".25" />
        <defs>
          <clipPath id="nf-receipt-feed">
            <rect x="90" y="35" width="240" height="210" />
          </clipPath>
        </defs>
        <g class="nf-ticket-feed">
          <g class="nf-ticket-idle">
            <g class="nf-ticket">
              <path class="nf-paper" stroke="var(--rule)" d="M116 36h168v184l-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6z" />
              <text class="nf-fill" text-anchor="middle" x="200" y="72" font-size="11" letter-spacing="3">YINYANG STORE</text>
              <text class="nf-fill-accent" x="200" y="117" text-anchor="middle" font-size="43" font-weight="600">404</text>
              <path class="nf-border-stroke nf-line" stroke-dasharray="2 5" d="M132 130h136" />
              <text class="nf-muted" x="134" y="150" font-size="10">页面 × 0</text>
              <text class="nf-muted" x="266" y="150" text-anchor="end" font-size="10">¥ 0.00</text>
              <text class="nf-ticket-reason nf-fill" text-anchor="middle" x="200" y="175" font-size="11"></text>
              <path
                class="nf-ink-stroke"
                stroke-width="2"
                d="M155 188v15m5-15v15m8-15v15m4-15v15m8-15v15m5-15v15m8-15v15m7-15v15m4-15v15m8-15v15m5-15v15m7-15v15m5-15v15m9-15v15m5-15v15"
              />
            </g>
          </g>
        </g>
      </svg>
    </button>
    <p role="status" class="nf-receipt-status"></p>
  </div>
  <a class="nf-receipt-home" data-nf-home>离店 → 首页</a>
`

export default function mountReceipt(host: HTMLElement, { home, scope }: SceneProps) {
  const section = createScene(host, { name: "receipt", title: "缺页小票", styles, html: markup })
  const play = section.querySelector<HTMLButtonElement>(".nf-play")!
  const svg = section.querySelector<SVGSVGElement>("svg")!
  const feed = section.querySelector<SVGGElement>(".nf-ticket-feed")!
  const ticket = section.querySelector<SVGGElement>(".nf-ticket")!
  const reasonNode = section.querySelector<SVGTextElement>(".nf-ticket-reason")!
  const status = section.querySelector<HTMLParagraphElement>(".nf-receipt-status")!
  section.querySelector<HTMLAnchorElement>("[data-nf-home]")!.href = home

  const tools = attachSceneMotion(svg, scope)
  const reasons = ["页面被猫叼走了", "服务器去喝奶茶了", "这一页提前下班了", "内容正在环游宇宙", "作者忘了带这一页"]
  const message = signal("")
  const dragging = signal(false)
  const printing = signal(false)
  const reason = signal(reasons[0]!)

  scope.effect(() => {
    play.classList.toggle("nf-dragging", dragging.value)
    play.classList.toggle("nf-printing", printing.value)
    play.setAttribute("aria-busy", String(printing.value))
    reasonNode.textContent = "原因：" + reason.value
    status.textContent = message.value
    if (message.value) status.setAttribute("aria-label", "已重新开票，原因：" + reason.value)
    else status.removeAttribute("aria-label")
  })

  let busy = false
  let count = 0
  let cancelReturn: (() => void) | null = null

  function finishPrint() {
    busy = false
    printing.value = false
    feed.removeAttribute("clip-path")
    message.value = "已重新开票"
  }

  function pose() {
    const matrix = new DOMMatrix(getComputedStyle(ticket).transform)
    return { x: matrix.e, y: matrix.f, angle: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI }
  }

  function writePose(value: Pose) {
    ticket.style.transform = "translate(" + value.x + "px," + value.y + "px) rotate(" + value.angle + "deg)"
  }

  function feedTicket() {
    reason.value = reasons[++count % reasons.length]!
    ticket.style.transform = ""
    feed.setAttribute("clip-path", "url(#nf-receipt-feed)")
    tools.animate(
      ticket,
      [
        { transform: "translateY(-130px)", opacity: 0 },
        { transform: "translateY(4px)", opacity: 1, offset: 0.8 },
        { transform: "translateY(0)", opacity: 1 }
      ],
      { duration: 650, easing: "cubic-bezier(.2,.8,.3,1)", fill: "both" },
      finishPrint
    )
  }

  function print() {
    if (busy) return
    busy = true
    printing.value = true
    const from = getComputedStyle(ticket).transform
    const position = new DOMMatrix(from)
    if (cancelReturn) cancelReturn()
    feed.removeAttribute("clip-path")
    message.value = ""
    tools.animate(
      ticket,
      [
        { transform: from, opacity: 1 },
        { transform: "translate(" + position.e + "px," + (position.f + 135) + "px) rotate(12deg)", opacity: 0 }
      ],
      { duration: 420, easing: "cubic-bezier(.4,0,.7,1)", fill: "both" },
      feedTicket
    )
  }

  tools.drag(
    ticket,
    () => {
      if (busy) return false
      if (cancelReturn) cancelReturn()
      feed.removeAttribute("clip-path")
      message.value = ""
      dragging.value = true
    },
    (p, origin) => {
      ticket.style.transform = "translate(" + (p.x - origin.x) + "px," + (p.y - origin.y) + "px) rotate(" + Math.max(-12, Math.min(12, (p.x - origin.x) / 15)) + "deg)"
    },
    (p, origin, moved, cancelled, releaseVelocity) => {
      dragging.value = false
      if (!moved && !cancelled) return
      if (!cancelled && p.y - origin.y > 38) print()
      else {
        const speed = releaseVelocity || { x: 0, y: 0 }
        cancelReturn = tools.springTo(
          pose(),
          writePose,
          { x: 0, y: 0, angle: 0 },
          {
            stiffness: 0.2,
            damping: 0.62,
            velocity: { x: (speed.x || 0) * 16.67, y: (speed.y || 0) * 16.67, angle: 0 },
            threshold: 0.12,
            speedThreshold: 0.02
          },
          () => {
            cancelReturn = null
          }
        )
      }
    }
  )

  scope.on(play, "click", (event) => {
    if (tools.canActivate(event)) print()
  })
}
