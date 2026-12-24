import { realpath, stat } from "node:fs/promises"
import { dirname, extname, isAbsolute, relative, resolve, sep } from "node:path"
import { render } from "astro:content"
import type { Entry } from "./content"
import { isRelativeResource } from "../markdown/resources"

interface Attachment {
  path: string
  file: string
}

const byEntry = new Map<string, Promise<ReadonlyMap<string, Attachment>>>()

export function publishedAttachments(entry: Entry, frontmatter?: { assetReferences?: unknown }): Promise<ReadonlyMap<string, Attachment>> {
  if (import.meta.env.DEV) return loadAttachments(entry, frontmatter)
  const key = entry.collection + "/" + entry.id
  const cached = byEntry.get(key)
  if (cached) return cached
  const attachments = loadAttachments(entry, frontmatter)
  byEntry.set(key, attachments)
  return attachments
}

async function loadAttachments(entry: Entry, frontmatter?: { assetReferences?: unknown }) {
  const attachments = new Map<string, Attachment>()
  if (entry.data.draft || !entry.filePath) return attachments
  let references = frontmatter?.assetReferences
  if (references === undefined) {
    const cached = entry.rendered?.metadata?.frontmatter
    references = cached && typeof cached === "object" && "assetReferences" in cached ? cached.assetReferences : (await render(entry)).remarkPluginFrontmatter.assetReferences
  }
  const hrefs = new Set([...(Array.isArray(references) ? references : []), entry.data.cover].filter(isRelativeResource))
  if (!hrefs.size) return attachments
  const root = dirname(resolve(entry.filePath))
  const physicalRoot = await realpath(root).catch(() => undefined)
  if (!physicalRoot) return attachments
  const resolved = await Promise.all([...hrefs].map(async (href) => [href, await localAttachment(root, physicalRoot, href)] as const))
  for (const [href, attachment] of resolved) {
    if (attachment) attachments.set(href, attachment)
  }
  return attachments
}

async function localAttachment(root: string, physicalRoot: string, href: string): Promise<Attachment | undefined> {
  let path: string
  try {
    path = decodeURIComponent(href.split(/[?#]/u, 1)[0]).replaceAll("\\", "/")
  } catch {
    return
  }
  const segments = path.split("/").filter((segment) => segment !== ".")
  if (!path || isAbsolute(path) || segments.some((part) => !part || part === ".." || part.startsWith(".") || part.includes("\0"))) return
  // A Markdown entry is published through its collection route.
  if (extname(path).toLowerCase() === ".md") return
  try {
    const file = await realpath(resolve(root, ...segments))
    const physicalPath = relative(physicalRoot, file)
    if (!physicalPath || physicalPath.startsWith(".." + sep) || isAbsolute(physicalPath) || !(await stat(file)).isFile()) return
    return { path: segments.join("/"), file }
  } catch {
    return
  }
}
