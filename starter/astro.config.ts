import { defineConfig } from "astro/config"
import yinyang from "astro-theme-yinyang"

export default defineConfig({
  site: process.env.SITE_URL || "https://example.com",
  base: process.env.SITE_BASE || "/",
  integrations: [
    yinyang({
      title: "我的博客",
      description: "记录阅读与生活",
      author: "作者",
      navigation: [
        { label: "Blog", href: "/", icon: "home", section: "/posts/" },
        { label: "Notes", href: "/notes/", icon: "notes", section: "/notes/" },
        { label: "Tags", href: "/tags/", icon: "tags", section: "/tags/" },
        { label: "RSS", href: "/index.xml", icon: "rss" }
      ],
      notFound: {
        // 交互式 not found，为空则只显示静态 404
        available: ["sleep", "black-hole", "flashlight", "receipt", "constellation", "puzzle", "terminal", "channel", "cat", "draw-home"]
      },
      colorScheme: {
        default: "indigo",
        available: ["indigo", "violet", "teal", "amber", "rose", "graphite"],
        allowUserChoice: true
      }
    })
  ]
})
