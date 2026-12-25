import type { AstroIntegration } from "astro"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { unified } from "@astrojs/markdown-remark"
import tailwind from "@tailwindcss/vite"
import remarkMath from "remark-math"
import rehypeKatex from "rehype-katex"
import "katex/contrib/mhchem"
import { remarkLegacyMath } from "./core/markdown/legacy-math.ts"
import { remarkSidenotes } from "./features/reading/sidenotes/sidenotes.markdown.ts"
import { rehypeReading } from "./features/reading/shell/reading.markdown.ts"
import { remarkTableSource } from "./core/markdown/tables.ts"
import { buildFonts } from "./core/publishing/build-fonts.ts"
import { inlineReading } from "./core/publishing/inline-reading.ts"
import { morphIconsPlugin } from "./core/publishing/morph-icons-plugin.ts"
import type { ThemeOptions } from "./site.config.ts"

export type { NavigationItem, OriginalMarkdownOptions, RobotsOptions, SchemaType, SeoOptions, ThemeOptions } from "./site.config.ts"

const routes = {
  "/": "index.astro",
  "/404": "404.astro",
  "/404-articles.json": "404-articles.json.ts",
  "/index.xml": "index.xml.ts",
  "/rss.xsl": "rss.xsl.ts",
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

const markdownRoutes = {
  "/index.md": "index.md.ts",
  "/tags.md": "tags.md.ts",
  "/tags/[tag].md": "tags/[tag].md.ts",
  "/notes.md": "notes.md.ts",
  "/notes/[month].md": "notes/[month].md.ts",
  "/notes/tags.md": "notes/tags.md.ts",
  "/notes/tags/[tag].md": "notes/tags/[tag].md.ts",
  "/notes/tags/[tag]/page/[page].md": "notes/tags/[tag]/page/[page].md.ts"
}

export default function yinyang(options: ThemeOptions = {}): AstroIntegration[] {
  let cacheDir: string | undefined
  return [
    {
      name: "astro-theme-yinyang",
      hooks: {
        "astro:config:done": ({ config }) => {
          cacheDir = fileURLToPath(config.cacheDir)
        },
        "astro:build:done": ({ dir }) => buildFonts({ dir, cacheDir }),
        "astro:config:setup": ({ config, command, injectRoute, updateConfig }) => {
          cacheDir = fileURLToPath(config.cacheDir)
          if (!options.favicon) {
            injectRoute({ pattern: "/logo.png", entrypoint: new URL("./routes/logo.png.ts", import.meta.url) })
            injectRoute({ pattern: "/favicon.ico", entrypoint: new URL("./routes/favicon.ico.ts", import.meta.url) })
          }
          if (options.robots !== false) injectRoute({ pattern: "/robots.txt", entrypoint: new URL("./routes/robots.txt.ts", import.meta.url) })
          if (options.sitemap !== false) injectRoute({ pattern: "/sitemap.xml", entrypoint: new URL("./routes/sitemap.xml.ts", import.meta.url) })
          if (options.llms !== false) injectRoute({ pattern: "/llms.txt", entrypoint: new URL("./routes/llms.txt.ts", import.meta.url) })
          if (options.manifest !== false) injectRoute({ pattern: "/site.webmanifest", entrypoint: new URL("./routes/site.webmanifest.ts", import.meta.url) })
          if ((options.seo?.ogImage ?? true) === true) injectRoute({ pattern: "/og/[...slug].png", entrypoint: new URL("./routes/og/[...slug].png.ts", import.meta.url) })
          if (options.originalMarkdown !== false) {
            for (const [pattern, file] of Object.entries(markdownRoutes)) {
              injectRoute({ pattern, entrypoint: new URL("./routes/" + file, import.meta.url) })
            }
          }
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
                    const cleanId = id.split("?", 1)[0].replaceAll("\\", "/")
                    if (cleanId.endsWith("/katex/dist/katex.min.css")) {
                      return css.replace(/,url\([^)]+\.(?:woff|ttf)\) format\("[^"]+"\)/gu, "")
                    }
                    if (cleanId.endsWith("/lxgwwenkaigb-medium/result.css")) {
                      return css.replaceAll('font-family:"LXGW WenKai GB Medium"', 'font-family:"LXGW WenKai GB"').replaceAll("font-weight: 500;", "font-weight: 500 700;")
                    }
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
                __YINYANG_CACHE_DIR__: JSON.stringify(cacheDir),
                __YINYANG_PUBLIC_DIR__: JSON.stringify(fileURLToPath(config.publicDir)),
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
