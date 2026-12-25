import type { APIRoute } from "astro"
import { homeMarkdown, markdownResponse, siteOrigin } from "../core/publishing/markdown-pages"

export const GET: APIRoute = async ({ site }) => markdownResponse(await homeMarkdown(siteOrigin(site)))
