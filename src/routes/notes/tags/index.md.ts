import type { APIRoute } from "astro"
import { markdownResponse, siteOrigin, tagIndexMarkdown } from "../../../core/publishing/markdown-pages"

export const GET: APIRoute = async ({ site }) => markdownResponse(await tagIndexMarkdown("notes", siteOrigin(site)))
