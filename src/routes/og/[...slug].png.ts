import type { APIRoute, GetStaticPaths } from "astro"
import { published } from "../../core/publishing/content"
import { entryOgCard, ogSlugForEntry, prepareOgBuild, renderOgPng, siteOgCard, type OgCardData } from "../../core/publishing/og-image"

export const getStaticPaths = (async () => {
  const origin = new URL(import.meta.env.SITE || "https://example.com")
  const base = import.meta.env.BASE_URL
  const siteCard: OgCardData = siteOgCard(origin, base)
  const [posts, notes] = await Promise.all([published("posts"), published("notes")])
  const entryCards = [...posts, ...notes]
    .filter((entry) => !entry.data.cover)
    .map((entry) => ({ params: { slug: ogSlugForEntry(entry) }, props: { card: entryOgCard(entry, origin, base) } }))
  const paths = [{ params: { slug: "site" }, props: { card: siteCard } }, ...entryCards]
  await prepareOgBuild(paths.map(({ props: { card } }) => card))
  return paths
}) satisfies GetStaticPaths

export const GET: APIRoute = async ({ props }) => {
  const png = await renderOgPng(props.card as OgCardData)
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png" }
  })
}
