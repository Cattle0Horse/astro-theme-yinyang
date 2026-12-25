import { defineCollection } from "astro:content"
import { glob, type Loader } from "astro/loaders"
import { z } from "astro/zod"

function generateId({ entry }: { entry: string }) {
  return entry
    .replaceAll("\\", "/")
    .replace(/(?:\/index)?\.md$/u, "")
    .toLowerCase()
}

function publishedGlob(options: Parameters<typeof glob>[0]): Loader {
  const base = glob(options)
  return {
    name: "yinyang:published-glob",
    async load(context) {
      for (const entry of context.store.values()) {
        if (entry.data.draft === true) context.store.delete(entry.id)
      }
      await base.load({
        ...context,
        store: {
          ...context.store,
          set(entry) {
            if (entry.data.draft === true) {
              if (context.store.has(entry.id)) context.store.delete(entry.id)
              return false
            }
            return context.store.set(entry)
          }
        }
      })
    }
  }
}

function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}(?:T.+(?:Z|[+-]\d{2}:\d{2}))?$/u.test(value) && Number.isFinite(Date.parse(value)) && new Date(value.slice(0, 10)).toISOString().startsWith(value.slice(0, 10))
}

const date = z
  .union([z.string(), z.date()])
  .transform((value) => (value instanceof Date ? value.toISOString() : value))
  .refine(validDate, "Use YYYY-MM-DD or an ISO timestamp with a timezone")
const common = {
  date,
  updated: date.optional(),
  tags: z.array(z.string().trim().min(1)).default([]),
  draft: z.boolean().default(false),
  lang: z
    .string()
    .trim()
    .refine((value) => {
      try {
        return Intl.getCanonicalLocales(value).length === 1
      } catch {
        return false
      }
    }, "Use a language tag such as en or zh-CN")
    .optional(),
  description: z.string().optional(),
  toc: z.boolean().default(true),
  ai: z.enum(["none", "assisted", "generated"]).optional(),
  cover: z.string().optional(),
  coverAlt: z.string().trim().min(1).optional()
}
const posts = defineCollection({
  loader: publishedGlob({ base: "./src/content/posts", pattern: "**/index.md", generateId }),
  schema: z.object({ ...common, title: z.string().trim().min(1), priorityImage: z.boolean().default(false) })
})
const notes = defineCollection({
  loader: publishedGlob({ base: "./src/content/notes", pattern: "[0-9][0-9][0-9][0-9]-{01,02,03,04,05,06,07,08,09,10,11,12}/[0-9][0-9][0-9].md", generateId }),
  schema: z.object({
    ...common,
    title: z.string().trim().optional(),
    source: z.union([z.string(), z.array(z.string())]).optional()
  })
})

export const collections = { posts, notes }
