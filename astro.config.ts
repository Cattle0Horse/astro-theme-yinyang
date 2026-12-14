import { defineConfig } from "astro/config"
import { visualizer } from "rollup-plugin-visualizer"
import yinyang from "./src/integration"

export default defineConfig({
  site: process.env.SITE_URL || "https://example.com",
  base: process.env.SITE_BASE || "/",
  devToolbar: { enabled: false },
  vite: {
    plugins:
      process.env.ANALYZE_BUNDLE === "1"
        ? [{ ...visualizer({ filename: ".astro/reports/bundle.html", gzipSize: true }), applyToEnvironment: (environment) => environment.name === "client" }]
        : []
  },
  integrations: [yinyang({ postsPerPage: 10 })]
})
