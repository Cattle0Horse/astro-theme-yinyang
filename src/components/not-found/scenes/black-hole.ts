import { signal } from "../../../lib/client/runtime/signals"
import { attachSceneMotion, createScene, type SceneProps } from "../scene"
import styles from "./black-hole.css?inline"

const markup = `
  <div class="nf-black-hole-stage">
    <button type="button" class="nf-art nf-play nf-reference-play" aria-label="点击让黑洞吸走数字，再点击捞回来" aria-pressed="false">
      <svg class="nf-reference-art" aria-hidden="true" viewBox="0 0 400 245">
        <g class="nf-hole-disc">
          <ellipse class="nf-line nf-border-stroke" cx="200" cy="128" rx="132" ry="44" transform="rotate(-22 200 128)" />
          <ellipse class="nf-line nf-accent-stroke" cx="200" cy="128" rx="111" ry="29" transform="rotate(-22 200 128)" opacity=".6" />
          <circle class="nf-soft" cx="200" cy="128" r="61" />
          <circle fill="var(--nf-void)" cx="200" cy="128" r="41" />
          <circle fill="none" class="nf-accent-stroke" cx="200" cy="128" r="48" stroke-width="3" stroke-dasharray="180 125" transform="rotate(-40 200 128)" />
        </g>
        <g class="nf-hole-orbit">
          <g class="nf-hole-numbers nf-fill-accent" font-size="74" font-weight="600">
            <text x="45" y="126" transform="rotate(-18 72 100)">4</text>
            <text x="190" y="49" font-size="42" transform="rotate(22 204 32)">0</text>
            <text x="301" y="195" transform="rotate(18 320 180)">4</text>
          </g>
        </g>
        <g class="nf-muted">
          <circle cx="68" cy="41" r="2" />
          <circle cx="330" cy="53" r="2" />
          <circle cx="98" cy="204" r="1.5" />
          <path d="M326 100h10m-5-5v10" stroke="var(--muted)" />
        </g>
      </svg>
    </button>
    <p role="status" class="nf-black-hole-status"></p>
  </div>
  <a class="nf-black-hole-exit" data-nf-home>↗ 脱离引力</a>
`

export default function mountBlackHole(host: HTMLElement, { home, scope }: SceneProps) {
  const section = createScene(host, { name: "black-hole", title: "页面掉进黑洞", styles, html: markup })
  const button = section.querySelector<HTMLButtonElement>(".nf-play")!
  const svg = section.querySelector<SVGSVGElement>("svg")!
  const status = section.querySelector<HTMLParagraphElement>(".nf-black-hole-status")!
  section.querySelector<HTMLAnchorElement>("[data-nf-home]")!.href = home

  const motion = attachSceneMotion(svg, scope)
  const swallowed = signal(false)
  const message = signal("")

  scope.effect(() => {
    const on = swallowed.value
    button.classList.toggle("nf-swallowed", on)
    button.setAttribute("aria-pressed", String(on))
    status.textContent = message.value
  })

  scope.on(button, "click", () => {
    const next = !swallowed.value
    swallowed.value = next
    if (next) motion.emit(200, 128, 22)
    message.value = next ? "连 404，也被吸进去了" : "把数字捞回来了"
  })
}
