import { computed, signal } from "../../../lib/client/runtime/signals"
import { attachSceneMotion, createScene, type SceneProps } from "../scene"
import styles from "./channel.css?inline"

const markup = `
  <div class="nf-art nf-radio-field">
    <div class="nf-channel-display">
      <svg viewBox="0 0 640 360" aria-hidden="true">
        <path d="m198 102 68-63" class="nf-line" />
        <rect x="126" y="103" width="388" height="203" rx="18" class="nf-paper nf-line" />
        <rect x="151" y="130" width="238" height="52" rx="5" class="nf-soft" />
        <text x="269" y="163" class="nf-small nf-muted">88　 92　 96　 100　 108</text>
        <path d="M270 135v39" class="nf-line nf-accent nf-tuner-needle" />
        <g class="nf-line nf-muted">
          <path d="M155 208h230m-230 12h230m-230 12h230m-230 12h230m-230 12h230m-230 12h230" />
        </g>
        <g class="nf-knob">
          <circle cx="453" cy="226" r="33" class="nf-paper nf-line" />
          <path d="M453 226v-22" class="nf-line nf-accent" />
        </g>
        <text x="453" y="285" class="nf-small nf-muted">FM 404</text>
      </svg>
      <p role="status" class="nf-channel-status"></p>
    </div>
    <label class="nf-tuner-label">
      <span class="nf-frequency"></span>
      <input type="range" min="88" max="108" step="0.1" value="96" aria-label="调节频道频率" />
    </label>
    <div class="nf-station-slot"></div>
    <a class="nf-channel-home" data-nf-home>⌂ HOME <span>108.0 MHz</span></a>
  </div>
`

export default function mountChannel(host: HTMLElement, { home, articles, scope }: SceneProps) {
  const section = createScene(host, { name: "channel", title: "调到另一个频道", styles, html: markup })
  const field = section.querySelector<HTMLDivElement>(".nf-radio-field")!
  const svg = section.querySelector<SVGSVGElement>("svg")!
  const needle = section.querySelector<SVGPathElement>(".nf-tuner-needle")!
  const dial = section.querySelector<SVGGElement>(".nf-knob")!
  const status = section.querySelector<HTMLParagraphElement>(".nf-channel-status")!
  const readout = section.querySelector<HTMLSpanElement>(".nf-frequency")!
  const slider = section.querySelector<HTMLInputElement>('input[type="range"]')!
  const slot = section.querySelector<HTMLDivElement>(".nf-station-slot")!
  const homeLink = section.querySelector<HTMLAnchorElement>("[data-nf-home]")!
  homeLink.href = home

  const frequency = signal(96)
  const tuned = computed(() => {
    const value = frequency.value
    const homeFrequency = value >= 107.4
    const index = Math.round((value - 90) / 4)
    const station = !homeFrequency && index >= 0 && index < 5 && Math.abs(value - (90 + index * 4)) <= 0.6 ? articles[index] : undefined
    const message = homeFrequency ? "到家频道，随时欢迎回来" : station ? "信号清晰，有一个故事在等你" : articles.length ? "沙沙……再往旁边调一点" : "电台还没有故事，先回家看看吧"
    return { value, homeFrequency, station, message }
  })

  scope.effect(() => {
    const { value, homeFrequency, station, message } = tuned.value
    field.classList.toggle("nf-noise", !station && !homeFrequency)
    needle.style.transform = `translateX(${(value - 98) * 10}px)`
    dial.style.transform = `rotate(${(value - 98) * 14}deg)`
    status.textContent = message
    readout.textContent = value.toFixed(1) + " MHz"
    slider.value = String(value)
    homeLink.classList.toggle("nf-channel-tuned-home", homeFrequency)
    if (station) {
      const link = document.createElement("a")
      link.className = "nf-station"
      link.href = station.url
      link.textContent = `♫ ${station.title} ↗`
      slot.replaceChildren(link)
    } else {
      slot.replaceChildren()
    }
  })

  scope.on(slider, "input", () => {
    frequency.value = slider.valueAsNumber
  })

  const tools = attachSceneMotion(svg, scope)
  tools.drag(
    dial,
    () => {},
    ({ x, y }) => {
      const angle = (Math.atan2(x - 453, 226 - y) * 180) / Math.PI
      frequency.value = Math.round(Math.max(88, Math.min(108, 98 + angle / 14)) * 10) / 10
    },
    () => {}
  )
}
