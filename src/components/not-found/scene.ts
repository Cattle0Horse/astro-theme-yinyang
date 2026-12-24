import type { LifecycleScope } from "../../lib/client/runtime/scope"
import { createSceneMotion } from "./scene-runtime"

export interface ArticleLink {
  title: string
  url: string
}

export interface SceneProps {
  home: string
  articles: ArticleLink[]
  scope: LifecycleScope
}

export type SceneMount = (host: HTMLElement, props: SceneProps) => void

export function createScene(host: HTMLElement, options: { name: string; title: string; styles: string; html: string }) {
  const section = document.createElement("section")
  section.className = `nf-scene nf-${options.name}-scene`
  section.dataset.nfScene = options.name

  const style = document.createElement("style")
  style.textContent = options.styles

  const heading = document.createElement("h1")
  heading.className = "sr-only"
  heading.textContent = options.title

  const template = document.createElement("template")
  template.innerHTML = options.html

  section.append(style, heading, template.content)
  host.replaceChildren(section)
  return section
}

export function attachSceneMotion(svg: SVGSVGElement, scope: LifecycleScope) {
  const motion = createSceneMotion(svg)
  scope.cleanup(motion.dispose)
  return motion
}
