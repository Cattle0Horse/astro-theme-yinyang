import { File, House, Image, Link, NotebookPen, Rss, Tag, Tags, type LucideIcon } from "lucide-react"
import { basePath } from "../lib/server/content-format"
import type { NavigationItem } from "../site.config"

export interface NavigationLink {
  label: string
  href: string
  icon?: string | LucideIcon
  current?: "page" | "location"
}

const builtInIcons = new Map<string, LucideIcon>(Object.entries({ home: House, notes: NotebookPen, tags: Tags, rss: Rss, link: Link, file: File, tag: Tag, image: Image }))
const customIcons = import.meta.glob<string>(["/src/assets/icons/**/*.svg", "/assets/icons/**/*.svg"], { query: "?raw", import: "default", eager: true })

function resolveIcon(icon?: string) {
  const name = icon
    ?.trim()
    .replace(/^\//u, "")
    .replace(/\.svg$/u, "")

  if (!name) return
  if (/^(?:src\/)?assets\/icons\//u.test(name)) return customIcons[`/${name}.svg`] || undefined

  const svg = customIcons[`/src/assets/icons/${name}.svg`] ?? customIcons[`/assets/icons/${name}.svg`]
  return svg || builtInIcons.get(name)
}

function withoutTrailingSlash(path: string) {
  return path.replace(/\/+$/u, "")
}

export function resolveHeaderNavigation(items: readonly NavigationItem[], pageUrl: URL) {
  const pathname = withoutTrailingSlash(pageUrl.pathname)
  const root = withoutTrailingSlash(basePath("/"))
  const links: NavigationLink[] = []
  let currentPage: NavigationLink | undefined
  let currentSection: NavigationLink | undefined
  let currentSectionLength = 0

  for (const { label, href, icon, section } of items) {
    const local = href.startsWith("/") && !href.startsWith("//")
    const url = URL.parse(href, local ? pageUrl.origin : undefined)

    if (!label.trim() || !url || (url.protocol !== "https:" && url.protocol !== "http:")) continue
    if (local && (url.origin !== pageUrl.origin || url.pathname.startsWith("//"))) continue

    const link: NavigationLink = { label, href: url.href, icon: resolveIcon(icon) }
    links.push(link)
    if (!local) continue

    const path = basePath(url.pathname)
    link.href = path + url.search + url.hash
    if (withoutTrailingSlash(path) === pathname) currentPage ??= link

    const sectionUrl = section?.startsWith("/") ? URL.parse(section, pageUrl.origin) : null

    if (sectionUrl?.origin !== pageUrl.origin) continue
    const sectionPath = withoutTrailingSlash(basePath(sectionUrl.pathname))

    if (sectionPath === root || sectionPath.length <= currentSectionLength) continue
    if (pathname === sectionPath || pathname.startsWith(sectionPath + "/")) {
      currentSection = link
      currentSectionLength = sectionPath.length
    }
  }

  const current = currentPage ?? currentSection

  if (current) current.current = currentPage ? "page" : "location"
  return { links, currentLabel: current?.label ?? "Menu" }
}
