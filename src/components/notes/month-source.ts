import { prepareMonthLayout } from "./month-layout"
import { beginNavigationLoading } from "../../lib/navigation-loading"
import { prepareReadingFragment } from "../../lib/reading-resources"

// Fetching a month has no effect on the live document. Its owner decides
// whether the result still belongs to the list or the incoming Astro page.
export async function fetchMonth(path: string, month: string, signal: AbortSignal) {
  const response = await fetch(path, { signal })
  if (!response.ok) throw new Error("无法读取月份页")
  const html = await response.text()
  signal.throwIfAborted()
  const template = document.createElement("template")
  template.innerHTML = html
  const group = template.content.querySelector<HTMLElement>(".note-window > .note-month")
  if (!group || group.dataset.month !== month) throw new Error("月份页内容不匹配")
  const katex = template.content.querySelector<HTMLLinkElement>("link[data-katex-style]")
  group.remove()
  katex?.remove()
  return { group, katex }
}

type Month = Awaited<ReturnType<typeof fetchMonth>>

export function adoptMonth({ group, katex }: Month, page: Document) {
  if (katex && !page.head.querySelector("link[data-katex-style]")) page.head.append(katex)
  return group
}

interface MonthRequest {
  task: Promise<Month>
  controller: AbortController
  endLoading?: () => void
}

export function createMonthSource(months: string[], root: string, signal: AbortSignal) {
  const pending = new Map<number, MonthRequest>()
  const path = (index: number) => root + months[index] + "/"

  function release(index: number, request: MonthRequest) {
    request.endLoading?.()
    if (pending.get(index) === request) pending.delete(index)
  }

  function request(index: number, foreground: boolean) {
    let current = pending.get(index)
    if (!current) {
      const controller = new AbortController()
      const task = fetchMonth(path(index), months[index]!, controller.signal).then(async (month) => {
        await prepareMonthLayout(month.group, prepareReadingFragment(month.group))
        controller.signal.throwIfAborted()
        return month
      })
      const entry: MonthRequest = { controller, task: task.finally(() => release(index, entry)) }
      pending.set(index, entry)
      current = entry
    }
    if (foreground) current.endLoading ??= beginNavigationLoading()
    return current.task
  }

  // Background prefetch only becomes visible when the reader reaches the edge.
  function updatePending(index: number, foreground: boolean) {
    const current = pending.get(index)
    if (!current) return false
    if (foreground) current.endLoading ??= beginNavigationLoading()
    else {
      current.endLoading?.()
      current.endLoading = undefined
    }
    return true
  }

  function discardExcept(keep?: number) {
    for (const [index, request] of pending) {
      if (index === keep) continue
      request.controller.abort()
      release(index, request)
    }
  }

  signal.addEventListener("abort", () => discardExcept(), { once: true })
  return { path, request, discardExcept, updatePending }
}
