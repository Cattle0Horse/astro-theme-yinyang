import { signal } from "../../../lib/client/runtime/signals"
import { attachSceneMotion, createScene, type SceneProps } from "../scene"
import styles from "./constellation.css?inline"

const markup = `
  <div class="nf-constellation-stage">
    <button type="button" class="nf-art nf-play nf-reference-play" aria-label="划过星星连出 404，点击或按回车揭晓，再次点击重玩" aria-pressed="false">
      <svg class="nf-reference-art" aria-hidden="true" viewBox="0 0 400 245">
        <path class="nf-star-trail" />
        <g class="nf-constellation-lines nf-line nf-accent-stroke">
          <path d="m91 47-50 92h87m-28-92v142M168 54l-17 19v91l17 19h39l17-19V73l-17-19zM299 47l-50 92h87m-28-92v142" />
        </g>
        <g class="nf-stars nf-fill-accent">
          <circle class="nf-star" cx="91" cy="47" r="3" />
          <circle class="nf-star" cx="41" cy="139" r="3" />
          <circle class="nf-star" cx="128" cy="139" r="3" />
          <circle class="nf-star" cx="100" cy="189" r="3" />
          <circle class="nf-star" cx="100" cy="96" r="3" />
          <circle class="nf-star" cx="168" cy="54" r="3" />
          <circle class="nf-star" cx="151" cy="73" r="3" />
          <circle class="nf-star" cx="151" cy="164" r="3" />
          <circle class="nf-star" cx="168" cy="183" r="3" />
          <circle class="nf-star" cx="207" cy="183" r="3" />
          <circle class="nf-star" cx="224" cy="164" r="3" />
          <circle class="nf-star" cx="224" cy="73" r="3" />
          <circle class="nf-star" cx="207" cy="54" r="3" />
          <circle class="nf-star" cx="299" cy="47" r="3" />
          <circle class="nf-star" cx="249" cy="139" r="3" />
          <circle class="nf-star" cx="336" cy="139" r="3" />
          <circle class="nf-star" cx="308" cy="189" r="3" />
          <circle class="nf-star" cx="308" cy="96" r="3" />
        </g>
        <g class="nf-muted" opacity=".5">
          <circle cx="40" cy="35" r="1.5" />
          <circle cx="183" cy="27" r="1.5" />
          <circle cx="267" cy="26" r="1.5" />
          <circle cx="350" cy="74" r="1.5" />
          <circle cx="44" cy="194" r="1.5" />
          <circle cx="126" cy="220" r="1.5" />
          <circle cx="248" cy="209" r="1.5" />
          <circle cx="365" cy="176" r="1.5" />
          <circle cx="267" cy="80" r="1.5" />
        </g>
        <path d="m344 214 4-10 4 10-4-3z" class="nf-muted" />
        <text class="nf-muted" x="348" y="233" font-size="9" text-anchor="middle">N</text>
      </svg>
    </button>
    <p role="status" class="nf-constellation-status"></p>
  </div>
  <a class="nf-constellation-home" data-nf-home>✧ ─ ─ ⌂ 归航</a>
`

export default function mountConstellation(host: HTMLElement, { home, scope }: SceneProps) {
  const section = createScene(host, { name: "constellation", title: "星图走失", styles, html: markup })
  const play = section.querySelector<HTMLButtonElement>(".nf-play")!
  const svg = section.querySelector<SVGSVGElement>("svg")!
  const starsGroup = section.querySelector<SVGGElement>(".nf-stars")!
  const trail = section.querySelector<SVGPathElement>(".nf-star-trail")!
  const status = section.querySelector<HTMLParagraphElement>(".nf-constellation-status")!
  section.querySelector<HTMLAnchorElement>("[data-nf-home]")!.href = home

  const tools = attachSceneMotion(svg, scope)
  const message = signal("")
  const active = signal(false)

  scope.effect(() => {
    play.classList.toggle("nf-complete", active.value)
    play.setAttribute("aria-pressed", String(active.value))
    status.textContent = message.value
  })

  const stars = Array.from(starsGroup.children) as SVGCircleElement[]
  const visited = new Set<SVGCircleElement>()
  let complete = false
  stars.forEach((star, index) => {
    star.style.setProperty("--delay", -index * 0.37 + "s")
    star.style.setProperty("--twinkle", 2 + (index % 4) * 0.6 + "s")
  })

  function reveal() {
    complete = true
    active.value = true
    tools.emit(200, 120, 18)
    message.value = "找到啦，是一座 404 星座"
  }

  tools.listen(play, "pointermove", (event) => {
    if (complete) return
    const p = tools.point(event)
    const star = stars.find((node) => !visited.has(node) && Math.hypot(p.x - Number(node.getAttribute("cx")), p.y - Number(node.getAttribute("cy"))) < 18)
    if (!star) return
    visited.add(star)
    star.classList.add("nf-visited")
    trail.setAttribute(
      "d",
      Array.from(visited)
        .map((node, index) => (index ? "L" : "M") + node.getAttribute("cx") + " " + node.getAttribute("cy"))
        .join(" ")
    )
    tools.emit(Number(star.getAttribute("cx")), Number(star.getAttribute("cy")), 4)
    if (visited.size >= 6) reveal()
  })

  scope.on(play, "click", (event) => {
    if (!tools.canActivate(event)) return
    if (!complete) reveal()
    else {
      complete = false
      visited.clear()
      trail.setAttribute("d", "")
      stars.forEach((star) => star.classList.remove("nf-visited"))
      active.value = false
      message.value = "星星散开了，沿星光再找一次"
    }
  })

  tools.drag(
    play,
    () => {},
    () => {},
    () => {}
  )
}
