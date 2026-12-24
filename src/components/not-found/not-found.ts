import { deleteRegistry, emitAppEvent, onAppEvent, readRegistry, writeRegistry } from "../../lib/client/runtime/protocol"
import { createScope } from "../../lib/client/runtime/scope"
import { FALLBACK_TIMEOUT_MS, isSceneName, resolveScenes, scenes, selectScene, type SceneName } from "./catalog"
import type { ArticleLink, SceneMount } from "./scene"

const sceneLoaders: Record<SceneName, () => Promise<{ default: SceneMount }>> = {
  sleep: () => import("./scenes/sleep"),
  "black-hole": () => import("./scenes/black-hole"),
  flashlight: () => import("./scenes/flashlight"),
  receipt: () => import("./scenes/receipt"),
  constellation: () => import("./scenes/constellation"),
  puzzle: () => import("./scenes/puzzle"),
  terminal: () => import("./scenes/terminal"),
  channel: () => import("./scenes/channel"),
  cat: () => import("./scenes/cat"),
  "draw-home": () => import("./scenes/draw-home")
}

interface NotFoundController {
  dispose: () => void
}

function enterFallback(section: HTMLElement) {
  section.dataset.nfState = "fallback"
  emitAppEvent(section, "nf:settled")
}

async function loadArticles(url: string, signal: AbortSignal): Promise<ArticleLink[]> {
  try {
    const response = await fetch(url, { signal })
    if (!response.ok) return []
    const entries: unknown = await response.json()
    if (!Array.isArray(entries)) return []
    return entries.filter(
      (entry): entry is ArticleLink => entry && typeof entry.title === "string" && typeof entry.url === "string" && entry.url.startsWith("/") && !entry.url.startsWith("//")
    )
  } catch {
    return []
  }
}

function mountNotFound(section: HTMLElement) {
  if (section.dataset.nfState === "fallback") return () => {}
  const enabled = resolveScenes(section.dataset.nfEnabled?.split(",").filter(Boolean) ?? [])
  if (!enabled.length) return () => {}

  const home = section.dataset.nfHome ?? "/"
  const articlesUrl = section.dataset.nfArticles ?? "/404-articles.json"
  const preselected = section.dataset.nfSelected
  const bootManaged = isSceneName(preselected) && enabled.includes(preselected)
  const name = bootManaged ? preselected : selectScene(enabled, matchMedia("(max-width: 600px)").matches, new URL(location.href).searchParams.get("scene"))
  if (!name) {
    enterFallback(section)
    return () => {}
  }
  if (!bootManaged) section.dataset.nfSelected = name

  const scope = createScope()
  const host = section.querySelector<HTMLElement>("[data-nf-host]") ?? document.createElement("div")
  if (!host.isConnected) {
    host.dataset.nfHost = ""
    section.append(host)
  }

  scope.on(document, "astro:before-swap", scope.dispose, { once: true })
  onAppEvent(section, "nf:timeout", scope.dispose, { once: true, signal: scope.signal })

  const cancelTimeout = bootManaged
    ? undefined
    : scope.timeout(() => {
        scope.dispose()
        enterFallback(section)
      }, FALLBACK_TIMEOUT_MS)

  void Promise.all([sceneLoaders[name](), "articles" in scenes[name] ? loadArticles(articlesUrl, scope.signal) : []])
    .then(([module, links]) => {
      cancelTimeout?.()
      if (scope.disposed || section.dataset.nfState === "fallback" || !section.isConnected) return
      try {
        module.default(host, { home, articles: links, scope })
      } catch {
        scope.dispose()
        host.replaceChildren()
        enterFallback(section)
        return
      }
      section.dataset.nfState = "ready"
      emitAppEvent(section, "nf:settled")
    })
    .catch(() => {
      cancelTimeout?.()
      if (scope.disposed) return
      scope.dispose()
      enterFallback(section)
    })

  return () => {
    scope.dispose()
    host.replaceChildren()
  }
}

export function installNotFound() {
  readRegistry<NotFoundController>(document, "not-found")?.dispose()
  const scope = createScope()
  let activeSection: HTMLElement | undefined
  let unmountScene: (() => void) | undefined

  const unmount = () => {
    unmountScene?.()
    unmountScene = undefined
    activeSection = undefined
  }

  const sync = () => {
    const section = document.querySelector<HTMLElement>(".not-found[data-nf-enabled]")
    if (!section) {
      unmount()
      return
    }
    if (section === activeSection) return
    unmount()
    activeSection = section
    unmountScene = mountNotFound(section)
  }

  scope.on(document, "astro:before-swap", unmount)
  scope.on(document, "astro:after-swap", sync)

  const dispose = () => {
    scope.dispose()
    unmount()
    if (readRegistry<NotFoundController>(document, "not-found") === controller) deleteRegistry(document, "not-found")
  }

  const controller: NotFoundController = { dispose }
  writeRegistry(document, "not-found", controller)
  import.meta.hot?.dispose(dispose)
  sync()
}
