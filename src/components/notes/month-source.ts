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
  prepareReadingFragment(group)
  return group
}

export function createMonthSource(months: string[], root: string, signal: AbortSignal) {
  const pending = new Map<number, { task: Promise<Month>; controller: AbortController }>()
  const path = (index: number) => root + months[index] + "/"

  function request(index: number) {
    const current = pending.get(index)
    if (current) return current.task
    const controller = new AbortController()
    const task = fetchMonth(path(index), months[index]!, controller.signal).finally(() => {
      if (pending.get(index)?.controller === controller) pending.delete(index)
    })
    pending.set(index, { controller, task })
    return task
  }

  function discardExcept(keep?: number) {
    for (const [index, request] of pending) {
      if (index === keep) continue
      request.controller.abort()
      pending.delete(index)
    }
  }

  signal.addEventListener("abort", () => discardExcept(), { once: true })
  return { path, request, discardExcept, isPending: (index: number) => pending.has(index) }
}
