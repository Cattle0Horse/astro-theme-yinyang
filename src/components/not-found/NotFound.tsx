import { Component, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from "react"
import { FALLBACK_TIMEOUT_MS, isSceneName, scenes, selectScene, type SceneName } from "./catalog"
import type { ArticleLink, SceneProps } from "./Scene"

interface Props {
  home: string
  articles: string
  enabled: readonly SceneName[]
}

interface LoadedScene {
  View: ComponentType<SceneProps>
  articles: ArticleLink[]
}

const sceneLoaders: Record<SceneName, () => Promise<{ default: ComponentType<SceneProps> }>> = {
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

class SceneBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    this.props.onError()
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

function enterFallback(section: HTMLElement | null) {
  if (!section) return
  section.dataset.nfState = "fallback"
  section.dispatchEvent(new Event("nf:settled"))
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

export default function NotFound({ home, articles, enabled }: Props) {
  const hostRef = useRef<HTMLSpanElement>(null)
  const sectionRef = useRef<HTMLElement | null>(null)
  const [scene, setScene] = useState<LoadedScene>()

  useLayoutEffect(() => {
    if (!scene) return
    const section = sectionRef.current
    if (!section) return
    section.dataset.nfState = "ready"
    section.dispatchEvent(new Event("nf:settled"))
  }, [scene])

  useEffect(() => {
    const section = sectionRef.current ?? hostRef.current?.closest<HTMLElement>(".not-found") ?? null
    sectionRef.current = section
    if (section?.dataset.nfState === "fallback") return
    const preselected = section?.dataset.nfSelected
    const bootManaged = isSceneName(preselected) && enabled.includes(preselected)
    const name = bootManaged ? preselected : selectScene(enabled, matchMedia("(max-width: 600px)").matches, new URL(location.href).searchParams.get("scene"))
    if (!name) {
      enterFallback(section)
      return
    }
    if (section && !bootManaged) section.dataset.nfSelected = name
    const controller = new AbortController()
    const cancel = () => controller.abort()
    document.addEventListener("astro:before-swap", cancel, { once: true, signal: controller.signal })
    section?.addEventListener("nf:timeout", cancel, { once: true, signal: controller.signal })
    const timeout = bootManaged
      ? undefined
      : window.setTimeout(() => {
          cancel()
          enterFallback(section)
        }, FALLBACK_TIMEOUT_MS)
    void Promise.all([sceneLoaders[name](), "articles" in scenes[name] ? loadArticles(articles, controller.signal) : []])
      .then(([module, links]) => {
        if (controller.signal.aborted || section?.dataset.nfState === "fallback") return
        section?.dispatchEvent(new Event("nf:settled"))
        setScene({ View: module.default, articles: links })
      })
      .catch(() => {
        if (controller.signal.aborted) return
        controller.abort()
        enterFallback(section)
      })
      .finally(() => {
        if (timeout !== undefined) window.clearTimeout(timeout)
      })
    return () => {
      controller.abort()
      if (timeout !== undefined) window.clearTimeout(timeout)
    }
  }, [articles, enabled])

  if (!scene) return <span ref={hostRef} hidden />
  return (
    <SceneBoundary onError={() => enterFallback(sectionRef.current)}>
      <scene.View home={home} articles={scene.articles} />
    </SceneBoundary>
  )
}
