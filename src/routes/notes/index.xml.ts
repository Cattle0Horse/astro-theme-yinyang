import type { APIRoute } from "astro"
import { feed } from "../../lib/server/static-output"

export const GET: APIRoute = ({ site, url }) => feed("notes", site ?? url)
