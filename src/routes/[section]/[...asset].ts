import type { APIRoute } from "astro"
import { staticFiles, staticResponse } from "../../core/publishing/static-output"

export const getStaticPaths = staticFiles

export const GET: APIRoute = ({ props, site }) => staticResponse(props.source, site)
