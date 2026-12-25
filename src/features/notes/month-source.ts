import { prepareMonthLayout } from "./month-layout"
import { saveMonthSnapshot, takeMonthSnapshot } from "./month-snapshot"
import { prepareReadingFragment } from "../../core/runtime/feature-registry"

interface CachedMonth {
  html: string
  katex: string | null
  codeFont: string | null
}

interface Month {
  group: HTMLElement
  katex: HTMLLinkElement | null
  codeFont: HTMLLinkElement | null
}

function parseLink(markup: string | null): HTMLLinkElement | null {
  if (!markup) return null
  const template = document.createElement("template")
  template.innerHTML = markup
  const link = template.content.firstElementChild as HTMLLinkElement | null
  link?.remove()
  return link
}

// Fetching a month has no effect on the live document. Its owner decides
// whether the result still belongs to the list or the incoming Astro page.
async function fetchMonth(path: string, month: string, signal: AbortSignal): Promise<CachedMonth> {
  const response = await fetch(path, { signal })
  if (!response.ok) throw new Error("无法读取月份页")
  const html = await response.text()
  signal.throwIfAborted()
  const template = document.createElement("template")
  template.innerHTML = html
  const group = template.content.querySelector<HTMLElement>(".note-window > .note-month")
  if (!group || group.dataset.month !== month) throw new Error("月份页内容不匹配")
  const katex = template.content.querySelector<HTMLLinkElement>("link[data-katex-style]")
  const codeFont = template.content.querySelector<HTMLLinkElement>("link[data-code-font]")
  return { html: group.outerHTML, katex: katex?.outerHTML ?? null, codeFont: codeFont?.outerHTML ?? null }
}

function parseMonth({ html, katex, codeFont }: CachedMonth): Month {
  const template = document.createElement("template")
  template.innerHTML = html
  const group = template.content.firstElementChild as HTMLElement
  group.remove()
  return { group, katex: parseLink(katex), codeFont: parseLink(codeFont) }
}

export async function prepareMonth(cached: CachedMonth): Promise<Month> {
  const month = parseMonth(cached)
  await prepareMonthLayout(month.group, prepareReadingFragment(month.group))
  return month
}

export function adoptMonth({ group, katex, codeFont }: Month, page: Document) {
  if (katex && !page.head.querySelector("link[data-katex-style]")) page.head.append(katex)
  if (codeFont && !page.head.querySelector("link[data-code-font]")) page.head.append(codeFont)
  return group
}

interface MonthFetch {
  controller: AbortController
  task: Promise<CachedMonth>
}

function startFetch(root: string, key: string): MonthFetch {
  const controller = new AbortController()
  return { controller, task: fetchMonth(root + key + "/", key, controller.signal) }
}

// A slow return must neither hold the swap nor restart the same requests.
// The stream takes over any unfinished work when it mounts.
const restoring = new WeakMap<HTMLElement, () => Map<string, MonthFetch>>()

export async function prepareVisibleMonths(stream: HTMLElement, first: HTMLElement, following: string[], navigation: AbortSignal, budget: AbortSignal) {
  const requests = new Map(following.map((key) => [key, startFetch(stream.dataset.root!, key)]))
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
  const results = [...requests.entries()].map(async ([key, { task }]) => {
    try {
      const snapshot = await task
      if (navigation.aborted) return undefined
      const month = await prepareMonth(snapshot)
      return { key, snapshot, month }
    } catch {
      return undefined
    }
  })
  let tail = first
  for (const ready of results) {
    const item = await ready
    if (!item || navigation.aborted || budget.aborted) break
    const group = adoptMonth(item.month, stream.ownerDocument)
    saveMonthSnapshot(group, item.snapshot.html)
    tail.after(group)
    requests.delete(item.key)
    tail = group
  }
}

const MAX_CACHED = 16

export function createMonthSource(stream: HTMLElement, months: string[], signal: AbortSignal) {
  const indices = new Map(months.map((key, i) => [key, i]))
  const cache = new Map<string, CachedMonth>()
  const pending = restoring.get(stream)?.() ?? new Map<string, MonthFetch>()
  restoring.delete(stream)
  const path = (index: number) => stream.dataset.root + months[index] + "/"

  function setCached(key: string, entry: CachedMonth) {
    cache.delete(key)
    cache.set(key, entry)
    if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!)
  }

  const initialKatex = stream.ownerDocument.head.querySelector<HTMLLinkElement>("link[data-katex-style]")?.outerHTML ?? null
  const initialCodeFont = stream.ownerDocument.head.querySelector<HTMLLinkElement>("link[data-code-font]")?.outerHTML ?? null
  for (const group of stream.querySelectorAll<HTMLElement>(".note-window > .note-month")) {
    const html = takeMonthSnapshot(group)
    if (html && group.dataset.month) setCached(group.dataset.month, { html, katex: initialKatex, codeFont: initialCodeFont })
  }
  for (const [key, request] of pending) {
    void request.task.then(
      (snapshot) => {
        if (!signal.aborted) setCached(key, snapshot)
        if (pending.get(key) === request) pending.delete(key)
      },
      () => {}
    )
  }

  async function load(index: number) {
    const key = months[index]!
    const cached = cache.get(key)
    if (cached) {
      setCached(key, cached)
      return cached
    }
    let current = pending.get(key)
    if (!current) {
      current = startFetch(stream.dataset.root!, key)
      pending.set(key, current)
    }
    try {
      const snapshot = await current.task
      if (!signal.aborted) setCached(key, snapshot)
      return snapshot
    } finally {
      if (pending.get(key) === current) pending.delete(key)
    }
  }

  function discardExcept(keep?: ReadonlySet<number>) {
    for (const [key, request] of pending) {
      if (keep?.has(indices.get(key)!)) continue
      request.controller.abort()
      pending.delete(key)
    }
  }

  signal.addEventListener(
    "abort",
    () => {
      discardExcept()
      cache.clear()
    },
    { once: true }
  )
  return { path, load, discardExcept }
}
