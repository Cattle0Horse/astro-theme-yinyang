import { navigate } from "astro:transitions/client"
import { signal } from "../../../lib/client/runtime/signals"
import { attachSceneMotion, createScene, type SceneProps } from "../scene"
import type { Point } from "../scene-runtime"
import styles from "./sleep.css?inline"

const markup = `
  <div class="nf-sleep-stage">
    <button type="button" class="nf-art nf-play nf-reference-play nf-asleep" aria-label="眼球跟随窗口内的光标，点击轻轻戳一下" aria-pressed="false">
      <svg class="nf-reference-art" aria-hidden="true" viewBox="0 0 400 245">
        <text class="nf-fill nf-reference-digit" x="20" y="177">4</text>
        <text class="nf-fill nf-reference-digit" x="285" y="177">4</text>
        <g class="nf-sleep-face">
          <rect class="nf-soft" x="137" y="58" width="126" height="137" rx="63" />
          <g class="nf-eye-shut nf-line nf-accent-stroke">
            <path d="M160 116q12 12 24 0m32 0q12 12 24 0" />
          </g>
          <g class="nf-eye-open">
            <ellipse class="nf-paper" cx="171" cy="120" rx="18" ry="23" />
            <ellipse class="nf-paper" cx="229" cy="120" rx="18" ry="23" />
            <circle class="nf-fill nf-pupil nf-pupil-left" cx="171" cy="122" r="7" />
            <circle class="nf-fill nf-pupil nf-pupil-right" cx="229" cy="122" r="7" />
          </g>
          <path class="nf-line nf-accent-stroke" d="M190 153q10 8 20 0" />
        </g>
        <g class="nf-dreams nf-fill-accent" font-size="18">
          <text x="266" y="76">z</text>
          <text x="287" y="52" font-size="24">z</text>
          <text x="315" y="27" font-size="30">z</text>
        </g>
        <ellipse class="nf-soft" cx="200" cy="216" rx="110" ry="7" />
      </svg>
    </button>
    <p role="status" class="nf-sleep-status"></p>
  </div>
  <a class="nf-sleep-home" data-nf-home>☾ 让它睡吧，回家</a>
`

export default function mountSleep(host: HTMLElement, { home, scope }: SceneProps) {
  const section = createScene(host, { name: "sleep", title: "404 睡着了", styles, html: markup })
  const play = section.querySelector<HTMLButtonElement>(".nf-play")!
  const svg = section.querySelector<SVGSVGElement>("svg")!
  const face = section.querySelector<SVGGElement>(".nf-sleep-face")!
  const eyes = section.querySelector<SVGGElement>(".nf-eye-open")!
  const dreams = section.querySelector<SVGGElement>(".nf-dreams")!
  const leftPupil = section.querySelector<SVGCircleElement>(".nf-pupil-left")!
  const rightPupil = section.querySelector<SVGCircleElement>(".nf-pupil-right")!
  const status = section.querySelector<HTMLParagraphElement>(".nf-sleep-status")!
  const homeLink = section.querySelector<HTMLAnchorElement>("[data-nf-home]")!
  homeLink.href = home

  const tools = attachSceneMotion(svg, scope)
  const message = signal("")
  const awake = signal(false)
  const closing = signal(false)
  const leavingPage = signal(false)

  scope.effect(() => {
    play.classList.toggle("nf-awake", awake.value)
    play.classList.toggle("nf-asleep", !awake.value)
    play.classList.toggle("nf-falling-asleep", closing.value)
    play.setAttribute("aria-pressed", String(awake.value))
    if (leavingPage.value) homeLink.setAttribute("aria-disabled", "true")
    else homeLink.removeAttribute("aria-disabled")
    status.textContent = message.value
  })

  let timer = 0
  let cancelWake: (() => void) | null = null
  let cancelClose: (() => void) | null = null
  let cancelDreams: (() => void) | null = null
  let falling = false
  let afterSleep: (() => void) | null = null
  let leaving = false
  let motionOrigin: Point | null = null
  let lastPointer: Point | null = null
  let motionStarted = 0
  let isAwake = false

  function wake() {
    if (leaving) return
    const changed = !isAwake || falling
    tools.clearTimeout(timer)
    if (cancelClose) cancelClose()
    if (cancelDreams) cancelDreams()
    cancelClose = cancelDreams = null
    falling = false
    afterSleep = null
    isAwake = true
    awake.value = true
    closing.value = false
    if (changed) message.value = "嗯？有人在找我吗？"
  }

  function nap() {
    if (leaving || falling || !isAwake) return
    tools.clearTimeout(timer)
    timer = tools.setTimeout(fallAsleep, 1800)
  }

  function finishSleep() {
    cancelDreams = null
    falling = false
    closing.value = false
    message.value = "呼……睡着了"
    const done = afterSleep
    afterSleep = null
    if (done) done()
  }

  function showDreams() {
    cancelClose = null
    isAwake = false
    awake.value = false
    cancelDreams = tools.animate(dreams, [{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: "ease-out", fill: "both" }, finishSleep)
  }

  function fallAsleep(complete?: () => void) {
    if (complete) afterSleep = complete
    if (falling) return
    falling = true
    motionOrigin = lastPointer
    motionStarted = performance.now()
    message.value = leaving ? "嘘，慢慢睡着吧" : "困了，慢慢闭上眼睛"
    const from = getComputedStyle(eyes).scale
    closing.value = true
    if (isAwake) {
      cancelClose = tools.animate(eyes, [{ scale: from }, { scale: "1 .05" }], { duration: 420, easing: "ease-in-out", fill: "both" }, showDreams)
    } else showDreams()
  }

  tools.listen(document, "pointermove", (event) => {
    const point = { x: event.clientX, y: event.clientY }
    const now = performance.now()
    if (leaving) {
      lastPointer = point
      return
    }
    if (isAwake && !falling) {
      tools.clearTimeout(timer)
      motionOrigin = point
      motionStarted = now
    } else {
      if (!motionOrigin || now - motionStarted > 700) {
        motionOrigin = lastPointer || point
        motionStarted = now
      }
      if (Math.hypot(point.x - motionOrigin.x, point.y - motionOrigin.y) >= 36) {
        wake()
        motionOrigin = point
        motionStarted = now
      }
    }
    lastPointer = point
  })
  tools.listen(document, "pointerleave", nap)
  tools.listen(play, "focus", wake)
  tools.listen(play, "blur", nap)

  scope.on(play, "click", (event) => {
    if (!tools.canActivate(event) || leaving) return
    wake()
    const from = getComputedStyle(face).transform
    if (cancelWake) cancelWake()
    cancelWake = tools.animate(
      face,
      [
        { transform: from },
        { transform: "translateY(8px) scale(1.08,.9)", offset: 0.2 },
        { transform: "translateY(-12px) scale(.95,1.06)", offset: 0.5 },
        { transform: "translateY(0) scale(1)" }
      ],
      { duration: 800, easing: "cubic-bezier(.2,.8,.2,1)" }
    )
    tools.emit(200, 106, 9)
    message.value = "醒了醒了……你找哪一页？"
    if (window.matchMedia("(hover: none)").matches) nap()
  })

  tools.follow(document, (state) => {
    if (leaving) return
    for (const pupil of [leftPupil, rightPupil]) {
      pupil.style.transform = "translate(" + state.x * 7 + "px," + state.y * 7 + "px)"
    }
  })

  tools.listen(homeLink, "click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (leaving) return
    leaving = true
    leavingPage.value = true
    tools.clearTimeout(timer)
    fallAsleep(() => {
      void navigate(home)
    })
  })
}
