import { animateCodeHeight } from "../lib/code-block"
import { copyStatus, createCopyFeedback, prepareCopyIcon } from "../lib/copy-state"

async function copyMarkdown(source: string) {
  const clipboard = navigator.clipboard
  if (!clipboard) throw new Error("Clipboard unavailable")
  const markdown = fetch(source).then((response) => {
    if (!response.ok) throw new Error("Could not load Markdown")
    return response.text()
  })
  if (typeof ClipboardItem !== "undefined" && clipboard.write) {
    const text = markdown.then((value) => new Blob([value], { type: "text/plain" }))
    void text.catch(() => {})
    await clipboard.write([new ClipboardItem({ "text/plain": text })])
  } else await clipboard.writeText(await markdown)
}

export function mountReadingActions(article: HTMLElement) {
  const controller = new AbortController()
  const { signal } = controller
  const copyButtons = new Map<HTMLButtonElement, ReturnType<typeof createCopyFeedback>>()
  let openTable: Element | null = null

  function prepareCopy(event: Event) {
    if (event.target instanceof Element && event.target.closest('button[data-reading-action="copy"]')) prepareCopyIcon()
  }

  article.addEventListener("pointerover", prepareCopy, { signal })
  article.addEventListener("focusin", prepareCopy, { signal })

  function copy(button: HTMLButtonElement, write: () => Promise<void>) {
    let feedback = copyButtons.get(button)
    if (!feedback) {
      const message = button.parentElement?.querySelector('[role="status"]')
      feedback = createCopyFeedback((state) => {
        const status = state ? copyStatus[state] : ""
        if (state) button.dataset.copyState = state
        else delete button.dataset.copyState
        button.dataset.tooltip = status || button.getAttribute("aria-label") || ""
        if (message) message.textContent = status
      })
      copyButtons.set(button, feedback)
    }
    void feedback.copy(button, write)
  }

  article.addEventListener(
    "click",
    (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button[data-reading-action]") : null
      if (!button) return
      const pre = button.closest("[data-code-block]")?.querySelector<HTMLPreElement>(":scope > .scroll-fade > pre")
      const action = button.dataset.readingAction
      if (action === "copy") {
        const source = button.dataset.source
        if (source) return copy(button, () => copyMarkdown(source))
        const text =
          pre?.textContent ??
          button.closest(".table-frame")?.querySelector(":scope > .table-scroll > table")?.getAttribute("data-table-markdown") ??
          button.closest("[data-math-block]")?.getAttribute("data-math-source")
        if (text !== undefined && text !== null) copy(button, () => navigator.clipboard.writeText(text))
        return
      }
      if (!pre) return
      if (action === "lines") {
        const enabled = pre.toggleAttribute("data-line-numbers")
        button.setAttribute("aria-pressed", String(enabled))
        button.setAttribute("aria-label", enabled ? "隐藏行号" : "显示行号")
      } else if (action === "wrap") {
        animateCodeHeight(
          pre,
          () => {
            const enabled = pre.toggleAttribute("data-wrap")
            if (enabled) pre.scrollLeft = 0
            button.setAttribute("aria-pressed", String(enabled))
            button.setAttribute("aria-label", enabled ? "关闭自动换行" : "开启自动换行")
          },
          220
        )
      }
      button.dataset.tooltip = button.getAttribute("aria-label") ?? ""
    },
    { signal }
  )

  if (article.querySelector(".table-actions")) {
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (event.pointerType === "mouse") return
        const table = event.target instanceof Element ? event.target.closest(".table-frame") : null
        if (openTable === table) return
        openTable?.removeAttribute("data-actions-open")
        openTable = table && article.contains(table) ? table : null
        openTable?.setAttribute("data-actions-open", "")
      },
      { signal }
    )
  }

  return () => {
    controller.abort()
    openTable?.removeAttribute("data-actions-open")
    copyButtons.forEach((feedback) => feedback.reset())
    article.querySelectorAll("[data-code-motion]").forEach((pre) => {
      pre
        .getAnimations()
        .filter((animation) => animation.id === "code-motion")
        .forEach((animation) => animation.cancel())
    })
  }
}
