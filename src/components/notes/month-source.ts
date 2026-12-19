import { prepareMonthLayout } from "./month-layout"
import { beginNavigationLoading } from "../../lib/navigation-loading"
import { prepareReadingFragment } from "../../lib/reading-resources"

// Fetching a month has no effect on the live document. Its owner decides
// whether the result still belongs to the list or the incoming Astro page.
async function fetchMonth(path: string, month: string, signal: AbortSignal) {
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
  claimed?: boolean
  endLoading?: () => void
}

function loadMonth(root: string, key: string): MonthRequest {
  const controller = new AbortController()
  const task = fetchMonth(root + key + "/", key, controller.signal).then(async (month) => {
    await prepareMonthLayout(month.group, prepareReadingFragment(month.group))
    controller.signal.throwIfAborted()
    return month
  })
  return { controller, task }
}

// A slow return must neither hold the swap nor restart the same requests.
// The stream takes over any unfinished work when it mounts.
const restoring = new WeakMap<HTMLElement, () => Map<string, MonthRequest>>()

export async function prepareVisibleMonths(stream: HTMLElement, first: HTMLElement, following: string[], navigation: AbortSignal, budget: AbortSignal) {
  const requests = new Map(following.map((key) => [key, loadMonth(stream.dataset.root!, key)]))
  const abort = () => {
    for (const request of requests.values()) request.controller.abort()
  }
  navigation.addEventListener("abort", abort, { once: true })
  restoring.set(stream, () => {
    navigation.removeEventListener("abort", abort)
    return requests
  })
  // Fetch in parallel and insert in order. A later slow month must not hide
  // an earlier one. Failed requests stay available to the normal retry UI.
  const results = [...requests.values()].map(({ task }) => task.catch(() => undefined))
  let tail = first
  for (const ready of results) {
    const result = await ready
    if (!result || navigation.aborted || budget.aborted) break
    const group = adoptMonth(result, stream.ownerDocument)
    tail.after(group)
    requests.delete(group.dataset.month!)
    tail = group
  }
}

export function createMonthSource(stream: HTMLElement, months: string[], signal: AbortSignal) {
  const pending = restoring.get(stream)?.() ?? new Map<string, MonthRequest>()
  restoring.delete(stream)
  const path = (index: number) => stream.dataset.root + months[index] + "/"

  function release(key: string, request: MonthRequest) {
    request.endLoading?.()
    if (pending.get(key) === request) pending.delete(key)
  }

  function request(index: number, foreground: boolean) {
    const key = months[index]!
    const current = pending.get(key) ?? loadMonth(stream.dataset.root!, key)
    if (!current.claimed) {
      current.claimed = true
      current.task = current.task.finally(() => release(key, current))
      pending.set(key, current)
    }
    if (foreground) current.endLoading ??= beginNavigationLoading()
    return current.task
  }

  // Background prefetch only becomes visible when the reader reaches the edge.
  function updatePending(index: number, foreground: boolean) {
    const current = pending.get(months[index]!)
    if (!current?.claimed) return false
    if (foreground) current.endLoading ??= beginNavigationLoading()
    else {
      current.endLoading?.()
      current.endLoading = undefined
    }
    return true
  }

  function discardExcept(keep?: number) {
    for (const [key, request] of pending) {
      if (keep !== undefined && key === months[keep]) continue
      request.controller.abort()
      release(key, request)
    }
  }

  signal.addEventListener("abort", () => discardExcept(), { once: true })
  return { path, request, discardExcept, updatePending }
}
