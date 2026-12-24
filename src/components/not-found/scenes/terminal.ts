import { navigate } from "astro:transitions/client"
import { signal } from "../../../lib/client/runtime/signals"
import { createScene, type SceneProps } from "../scene"
import styles from "./terminal.css?inline"

interface Line {
  text: string
  href?: string
}

let nextTerminalId = 0

const markup = `
  <div class="nf-terminal">
    <div class="nf-terminal-bar">
      <span>● ● ●</span>
      <span>lost@wherever: ~</span>
    </div>
    <div class="nf-terminal-screen">
      <p><span class="nf-muted">$</span> find this-page</p>
      <p class="nf-terminal-error">404: page not found<span class="nf-caret">_</span></p>
      <div class="nf-terminal-output" role="log"></div>
      <form class="nf-terminal-form">
        <label>❯</label>
        <input
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          aria-label="终端命令：help、cd ~、pwd、ls、clear、home、random"
          placeholder="help / cd ~ / ls"
        />
        <button type="submit" class="icon-button" aria-label="执行命令" data-tooltip="执行命令">
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M20 4v7a4 4 0 0 1-4 4H4"></path>
            <path d="m9 10-5 5 5 5"></path>
          </svg>
        </button>
      </form>
      <div class="nf-terminal-footer">
        <p role="status" class="nf-terminal-status">路径不存在，好奇心仍可执行</p>
        <a class="nf-terminal-home" data-nf-home>$ cd ~ <span aria-hidden="true">↵</span></a>
      </div>
    </div>
  </div>
`

export default function mountTerminal(host: HTMLElement, { home, articles, scope }: SceneProps) {
  const section = createScene(host, { name: "terminal", title: "迷路终端", styles, html: markup })
  const output = section.querySelector<HTMLDivElement>(".nf-terminal-output")!
  const form = section.querySelector<HTMLFormElement>(".nf-terminal-form")!
  const label = form.querySelector<HTMLLabelElement>("label")!
  const input = form.querySelector<HTMLInputElement>("input")!
  section.querySelector<HTMLAnchorElement>("[data-nf-home]")!.href = home

  const inputId = `nf-terminal-input-${++nextTerminalId}`
  input.id = inputId
  label.htmlFor = inputId

  const lines = signal<Line[]>([])

  scope.effect(() => {
    const nodes = lines.value.map(({ text, href }) => {
      if (href) {
        const anchor = document.createElement("a")
        anchor.href = href
        anchor.textContent = text
        return anchor
      }
      const p = document.createElement("p")
      p.textContent = text
      return p
    })
    output.replaceChildren(...nodes)
    output.scrollTop = output.scrollHeight
  })

  scope.on(form, "submit", (event) => {
    event.preventDefault()
    const entered = input.value.trim()
    input.value = ""
    if (!entered) return
    const [verb, ...args] = entered.split(/\s+/u)
    const name = verb!.toLowerCase()
    if (name === "clear") {
      lines.value = []
      return
    }
    const next: Line[] = [{ text: "❯ " + entered }]
    const line = (text: string) => next.push({ text })
    if (name === "home") void navigate(home)
    else if (name === "cd") {
      if (args.length > 1) line("cd: too many arguments")
      else if (!args.length || ["~", "~/", "/"].includes(args[0]!)) void navigate(home)
      else line("cd: no such directory: " + args[0])
    } else if (name === "pwd") line(home)
    else if (name === "help") line("cd / cd ~ 回家 · pwd 当前目录\nls 文章列表 · clear 清屏\nhome 回家 · random 随机文章")
    else if (name === "ls") {
      if (!articles.length) line("这里还没有文章，试试 home")
      for (const article of articles.slice(0, 4)) next.push({ text: "↗ " + article.title, href: article.url })
    } else if (name === "random") {
      if (articles.length) void navigate(articles[Math.floor(Math.random() * articles.length)]!.url)
      else line("还没有文章可以探索，试试 home")
    } else if (name === "sudo") line("好奇心不需要管理员权限")
    else if (name === "404") line("你找到了：没找到")
    else line("command not found，试试 help")
    lines.value = [...lines.value, ...next].slice(-12)
  })
}
