import type { APIRoute } from "astro"
import { feed } from "../../core/publishing/static-output"

export const GET: APIRoute = ({ site, url }) => feed("notes", site ?? url)
