import type { MarkdownHeading } from "astro"
import type { articleMarkup } from "./markup"
import type { render } from "astro:content"

export type RenderedEntry = Omit<ReturnType<typeof articleMarkup>, "headings"> & { scope: string; toc: MarkdownHeading[] }

export type MarkdownContent = Awaited<ReturnType<typeof render>>["Content"]
