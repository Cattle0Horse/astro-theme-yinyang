import type { AstroIntegration } from "astro"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { unified } from "@astrojs/markdown-remark"
import react from "@astrojs/react"
import tailwind from "@tailwindcss/vite"
import remarkMath from "remark-math"
import rehypeKatex from "rehype-katex"
import "katex/contrib/mhchem"
import { remarkLegacyMath } from "./lib/markdown/legacy-math.ts"
import { remarkSidenotes } from "./lib/markdown/sidenotes.ts"
import { rehypeReading } from "./lib/markdown/reading.ts"
import { remarkTableSource } from "./lib/markdown/tables.ts"
import { buildFonts } from "./lib/build-fonts.ts"
import { inlineReading } from "./lib/inline-reading.ts"
import { morphIconsPlugin } from "./lib/morph-icons-plugin.ts"
import type { ThemeOptions } from "./site.config.ts"

export type { ManifestOptions, NavigationItem, RobotsOptions, RssOptions, SchemaType, SeoOptions, ThemeOptions } from "./site.config.ts"

const routes = {
  "/": "index.astro",
  "/404": "404.astro",
  "/404-articles.json": "404-articles.json.ts",
  "/index.xml": "index.xml.ts",
  "/posts/[...id]": "posts/[...id]/index.astro",
  "/tags": "tags/index.astro",
  "/tags/[tag]": "tags/[tag].astro",
  "/notes": "notes/index.astro",
  "/notes/index.xml": "notes/index.xml.ts",
  "/notes/[month]": "notes/[month]/index.astro",
  "/notes/[month]/[id]": "notes/[month]/[id]/index.astro",
  "/notes/tags": "notes/tags/index.astro",
  "/notes/tags/[tag]": "notes/tags/[tag]/index.astro",
  "/notes/tags/[tag]/page/[page]": "notes/tags/[tag]/page/[page].astro",
  "/[section]/[...asset]": "[section]/[...asset].ts"
}

export default function yinyang(options: ThemeOptions = {}): AstroIntegration[] {
  return [
    react(),
    {
      name: "astro-theme-yinyang",
      hooks: {
        "astro:build:done": buildFonts,
        "astro:config:setup": ({ command, injectRoute, updateConfig }) => {
          if (!options.favicon) {
            injectRoute({ pattern: "/logo.png", entrypoint: new URL("./routes/logo.png.ts", import.meta.url) })
            injectRoute({ pattern: "/favicon.ico", entrypoint: new URL("./routes/favicon.ico.ts", import.meta.url) })
          }
          if (options.robots !== false) injectRoute({ pattern: "/robots.txt", entrypoint: new URL("./routes/robots.txt.ts", import.meta.url) })
          if (options.sitemap !== false) injectRoute({ pattern: "/sitemap.xml", entrypoint: new URL("./routes/sitemap.xml.ts", import.meta.url) })
          if (options.llms !== false) injectRoute({ pattern: "/llms.txt", entrypoint: new URL("./routes/llms.txt.ts", import.meta.url) })
          if (options.manifest !== false) injectRoute({ pattern: "/site.webmanifest", entrypoint: new URL("./routes/site.webmanifest.ts", import.meta.url) })
          if (options.rss?.stylesheet !== false) injectRoute({ pattern: "/rss.xsl", entrypoint: new URL("./routes/rss.xsl.ts", import.meta.url) })
          if ((options.seo?.ogImage ?? true) === true) injectRoute({ pattern: "/og/[...slug].png", entrypoint: new URL("./routes/og/[...slug].png.ts", import.meta.url) })
          for (const [pattern, file] of Object.entries(routes)) {
            injectRoute({ pattern, entrypoint: new URL("./routes/" + file, import.meta.url) })
          }
          updateConfig({
            output: "static",
            prefetch: { prefetchAll: false, defaultStrategy: "hover" },
            image: { layout: "constrained", breakpoints: [400, 800, 1200, 1600] },
            // Local servers accept asset URLs and let missing paths reach the theme's 404.
            trailingSlash: command === "dev" || command === "preview" ? "ignore" : "always",
            build: { format: "directory" },
            vite: {
              plugins: [
                inlineReading(),
                morphIconsPlugin(),
                {
                  name: "yinyang:katex-woff2-only",
                  enforce: "pre",
                  transform(css, id) {
                    if (!id.split("?", 1)[0].replaceAll("\\", "/").endsWith("/katex/dist/katex.min.css")) return
                    return css.replace(/,url\([^)]+\.(?:woff|ttf)\) format\("[^"]+"\)/gu, "")
                  }
                },
                {
                  name: "yinyang:astro-transition-styles",
                  enforce: "pre",
                  async transform(css, id) {
                    if (!id.endsWith("/astro/components/viewtransitions.css")) return
                    const forwarded = /^\s*@import "(@astrojs\/vite-plugin-astro\/components\/viewtransitions\.css)";\s*$/u.exec(css)
                    if (forwarded) {
                      const source = await this.resolve(forwarded[1], id)
                      if (!source) return
                      this.addWatchFile(source.id)
                      css = await readFile(source.id, "utf8")
                    }
                    // Keep Astro's keyframes and drop its conditional animation reset.
                    return css.replace(/@media\s*\(\s*prefers-reduced-motion\s*\)\s*\{(?:[^{}]|\{[^{}]*\})*\}/gu, "")
                  }
                },
                tailwind()
              ],
              define: {
                __YINYANG_OPTIONS__: JSON.stringify(options),
                __YINYANG_OG_DEPS__: JSON.stringify({
                  satori: import.meta.resolve("satori"),
                  subsetFont: import.meta.resolve("subset-font"),
                  resvg: fileURLToPath(import.meta.resolve("@resvg/resvg-js")),
                  fontRegular: fileURLToPath(import.meta.resolve("@zf-web-font/opposans/OPPOSans-Regular.woff2")),
                  fontMedium: fileURLToPath(import.meta.resolve("@zf-web-font/opposans/OPPOSans-Medium.woff2"))
                })
              }
            },
            markdown: {
              syntaxHighlight: { type: "shiki", excludeLangs: ["math", "plaintext"] },
              shikiConfig: { themes: { light: "github-light-high-contrast", dark: "github-dark-high-contrast" } },
              processor: unified({
                smartypants: false,
                remarkPlugins: [remarkMath, remarkLegacyMath, remarkSidenotes, remarkTableSource],
                rehypePlugins: [[rehypeKatex, { errorColor: "var(--math-error)" }], rehypeReading]
              })
            }
          })
        }
      }
    }
  ]
}
