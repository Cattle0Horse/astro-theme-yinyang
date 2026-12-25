import type { APIRoute } from "astro"
import { markdownResponse, notesHomeMarkdown, siteOrigin } from "../../core/publishing/markdown-pages"

export const GET: APIRoute = async ({ site }) => markdownResponse(await notesHomeMarkdown(siteOrigin(site)))
