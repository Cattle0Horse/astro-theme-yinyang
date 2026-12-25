import type { APIRoute, GetStaticPaths } from "astro"
import { entryTitle, published } from "../../core/publishing/content"
import { dateParts } from "../../core/publishing/content-format"
import { ogHostLabel, ogSlugForEntry, prepareOgFonts, renderOgPng, sanitizeOgText, type OgCardData } from "../../core/publishing/og-image"
import { site } from "../../site.config"

export const getStaticPaths = (async () => {
  const origin = new URL(import.meta.env.SITE || "https://example.com")
  const host = ogHostLabel(origin, import.meta.env.BASE_URL)
  const siteCard: OgCardData = { kind: "site", title: site.title, description: site.description, host }
  const [posts, notes] = await Promise.all([published("posts"), published("notes")])
  const entryCards = [...posts, ...notes]
    .filter((entry) => !entry.data.cover)
    .map((entry) => {
      const { year, month, day } = dateParts(entry.data.date)
      const card: OgCardData = {
        kind: "entry",
        section: entry.collection === "posts" ? "Blog" : "Notes",
        title: entryTitle(entry),
        description: entry.data.description,
        date: `${year}.${month}.${day}`,
        tags: entry.data.tags,
        siteTitle: site.title,
        host
      }
      return { params: { slug: ogSlugForEntry(entry) }, props: { card } }
    })
  const paths = [{ params: { slug: "site" }, props: { card: siteCard } }, ...entryCards]
  await prepareOgFonts(
    paths.map(({ props: { card } }) =>
      card.kind === "site"
        ? sanitizeOgText(card.title) + sanitizeOgText(card.description) + card.host
        : card.section +
          sanitizeOgText(card.title) +
          sanitizeOgText(card.description ?? "") +
          card.date +
          card.tags.map(sanitizeOgText).join("") +
          sanitizeOgText(card.siteTitle) +
          card.host
    )
  )
  return paths
}) satisfies GetStaticPaths

export const GET: APIRoute = async ({ props }) => {
  const png = await renderOgPng(props.card as OgCardData)
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png" }
  })
}
