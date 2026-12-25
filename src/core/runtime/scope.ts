import { effect } from "./signals"

type ListenerOptions = boolean | AddEventListenerOptions

export interface LifecycleScope {
  readonly signal: AbortSignal
  readonly disposed: boolean
  on: {
    <K extends keyof WindowEventMap>(target: Window, type: K, listener: (this: Window, event: WindowEventMap[K]) => void, options?: ListenerOptions): void
    <K extends keyof DocumentEventMap>(target: Document, type: K, listener: (this: Document, event: DocumentEventMap[K]) => void, options?: ListenerOptions): void
    <K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, listener: (this: HTMLElement, event: HTMLElementEventMap[K]) => void, options?: ListenerOptions): void
    (target: EventTarget, type: string, listener: EventListenerOrEventListenerObject, options?: ListenerOptions): void
  }
  timeout: (callback: () => void, delay: number) => () => void
  raf: (callback: FrameRequestCallback) => () => void
  trackObserver: <T extends { disconnect: () => void }>(observer: T) => T
  effect: (fn: () => void | (() => void)) => () => void
  cleanup: (fn: () => void) => () => void
  child: () => LifecycleScope
  dispose: () => void
}

function mergeListenerOptions(signal: AbortSignal, options?: ListenerOptions): AddEventListenerOptions {
  if (typeof options === "boolean") return { capture: options, signal }
  if (!options) return { signal }
  if (!options.signal) return { ...options, signal }
  return { ...options, signal: AbortSignal.any([signal, options.signal]) }
}

export function createScope(parent?: AbortSignal): LifecycleScope {
  const controller = new AbortController()
  const signal = parent ? AbortSignal.any([controller.signal, parent]) : controller.signal
  const timers = new Set<number>()
  const frames = new Set<number>()
  const cleanups = new Set<() => void>()
  let isDisposed = false

  function dispose() {
    if (isDisposed) return
    isDisposed = true
    controller.abort()
    for (const id of timers) window.clearTimeout(id)
    timers.clear()
    for (const id of frames) window.cancelAnimationFrame(id)
    frames.clear()
    for (const fn of Array.from(cleanups)) {
      cleanups.delete(fn)
      fn()
    }
  }

  if (parent) {
    if (parent.aborted) dispose()
    else parent.addEventListener("abort", dispose, { once: true, signal: controller.signal })
  }

  const on = ((target: EventTarget, type: string, listener: EventListenerOrEventListenerObject, options?: ListenerOptions) => {
    if (isDisposed) return
    target.addEventListener(type, listener, mergeListenerOptions(signal, options))
  }) as LifecycleScope["on"]

  function timeout(callback: () => void, delay: number) {
    if (isDisposed) return () => {}
    const id = window.setTimeout(() => {
      timers.delete(id)
      if (!isDisposed) callback()
    }, delay)
    timers.add(id)
    return () => {
      if (!timers.delete(id)) return
      window.clearTimeout(id)
    }
  }

  function raf(callback: FrameRequestCallback) {
    if (isDisposed) return () => {}
    const id = window.requestAnimationFrame((time) => {
      frames.delete(id)
      if (!isDisposed) callback(time)
    })
    frames.add(id)
    return () => {
      if (!frames.delete(id)) return
      window.cancelAnimationFrame(id)
    }
  }

  function cleanup(fn: () => void) {
    if (isDisposed) {
      fn()
      return () => {}
    }
    cleanups.add(fn)
    return () => {
      cleanups.delete(fn)
    }
  }

  function trackObserver<T extends { disconnect: () => void }>(observer: T) {
    cleanup(() => observer.disconnect())
    return observer
  }

  function runEffect(fn: () => void | (() => void)) {
    if (isDisposed) return () => {}
    const stop = effect(fn)
    const unregister = cleanup(stop)
    return () => {
      unregister()
      stop()
    }
  }

  function child() {
    return createScope(signal)
  }

  return {
    signal,
    get disposed() {
      return isDisposed
    },
    on,
    timeout,
    raf,
    trackObserver,
    effect: runEffect,
    cleanup,
    child,
    dispose
  }
}
