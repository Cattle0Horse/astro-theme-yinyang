export interface NoteReadingPlace {
  month: string
  following: string[]
  entry?: string
  focus?: { entry: string; time: boolean }
  top: number
  brief: string[]
  closed: string[]
}

export interface AppHistoryState {
  index?: number
  scrollX?: number
  scrollY?: number
  yinyangReadingEntry?: string
  yinyangExpandedCode?: Record<string, number[]>
  notePlace?: NoteReadingPlace
}

export interface SidenoteOutlineDetail {
  kind: "blocks" | "text"
  targets: HTMLElement[]
  source?: HTMLElement
}

export interface SidenoteRevealDetail {
  reference: HTMLElement
  position?: number
  open?: () => void
}

export interface AppEventMap {
  "reading:reset": undefined
  "yinyang:reading-update": ParentNode | null
  "yinyang:reading-scroll-end": undefined
  "sidenote:outline": SidenoteOutlineDetail
  "sidenote:reveal": SidenoteRevealDetail
  "sidenote:suspend": undefined
  "nf:settled": undefined
  "nf:timeout": undefined
}

export type RegistryNamespace = "reading-feature" | "appearance-controls" | "note-month-html" | "not-found"

function registrySymbol(namespace: RegistryNamespace, key?: string) {
  return Symbol.for(key ? `yinyang.${namespace}:${key}` : `yinyang.${namespace}`)
}

export function readRegistry<T>(host: object, namespace: RegistryNamespace, key?: string): T | undefined {
  return Reflect.get(host, registrySymbol(namespace, key)) as T | undefined
}

export function writeRegistry<T>(host: object, namespace: RegistryNamespace, value: T, key?: string) {
  Reflect.set(host, registrySymbol(namespace, key), value)
}

export function deleteRegistry(host: object, namespace: RegistryNamespace, key?: string) {
  Reflect.deleteProperty(host, registrySymbol(namespace, key))
}

export function takeRegistry<T>(host: object, namespace: RegistryNamespace, key?: string): T | undefined {
  const symbol = registrySymbol(namespace, key)
  const value = Reflect.get(host, symbol) as T | undefined
  Reflect.deleteProperty(host, symbol)
  return value
}

export function emitAppEvent<K extends keyof AppEventMap>(
  target: EventTarget,
  type: K,
  ...args: AppEventMap[K] extends undefined ? [options?: EventInit] : [detail: AppEventMap[K], options?: EventInit]
) {
  const [first, second] = args
  if (first !== undefined && second !== undefined) {
    return target.dispatchEvent(new CustomEvent(type, { ...second, detail: first }))
  }
  if (type === "reading:reset" || type === "yinyang:reading-scroll-end" || type === "sidenote:suspend" || type === "nf:settled" || type === "nf:timeout") {
    return target.dispatchEvent(new Event(type, first as EventInit | undefined))
  }
  return target.dispatchEvent(new CustomEvent(type, { detail: first }))
}

export function onAppEvent<K extends keyof AppEventMap>(
  target: EventTarget,
  type: K,
  handler: AppEventMap[K] extends undefined ? (event: Event) => void : (detail: AppEventMap[K], event: CustomEvent<AppEventMap[K]>) => void,
  options?: boolean | AddEventListenerOptions
) {
  const listener: EventListener = (event) => {
    if (event instanceof CustomEvent) {
      ;(handler as (detail: AppEventMap[K], event: CustomEvent<AppEventMap[K]>) => void)(event.detail as AppEventMap[K], event)
    } else {
      ;(handler as (event: Event) => void)(event)
    }
  }
  target.addEventListener(type, listener, options)
  return () => target.removeEventListener(type, listener, options)
}

export function readHistoryState(): AppHistoryState {
  const state = history.state
  return state && typeof state === "object" ? (state as AppHistoryState) : {}
}

export function patchHistoryState(changes: Partial<AppHistoryState>, url: string | URL = "") {
  const next: AppHistoryState = { ...readHistoryState(), ...changes }
  history.replaceState(next, "", url)
  return next
}

export function pushHistoryState(changes: Partial<AppHistoryState>, url: string | URL) {
  const next: AppHistoryState = { ...readHistoryState(), ...changes }
  history.pushState(next, "", url)
  return next
}
