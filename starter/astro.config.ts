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
      language: "zh-CN",
      timeZone: "Asia/Shanghai",
      // 自定义图标放到 public/ 后取消注释（未设置时自动提供默认 /logo.png 和 /favicon.ico）
      // favicon: "favicon.svg",
      // 使用 SVG favicon 时可额外指定 iOS 主屏幕 PNG 图标
      // appleTouchIcon: "apple-touch-icon.png",
      // Notes 标签页每页条数
      postsPerPage: 30,
      // 为详情页与首页、标签、Notes、月份及分页路径输出对应 .md（首页为 /index.md）
      // 也可传对象细分控制：{ frontmatter: false, indexNotice: false } 或 { indexNotice: "> 完整索引见 {llmsUrl}" }
      originalMarkdown: true,
      // 取消注释并填入 owner/repo 后显示“编辑原文”和文末纠错链接（默认也会读取 GITHUB_REPOSITORY）
      // editPage: { repository: "owner/repo", branch: "main" },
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
      },
      // 以下站点能力默认开启；设为 false 后不注入对应路由，便于改用 public/ 或 src/pages/ 自定义文件
      // 也可传对象自定义：{ disallow: ["/private/"], extra: "Crawl-delay: 10" }
      robots: true,
      sitemap: true,
      llms: true,
      manifest: true,
      seo: {
        // 首页 JSON-LD 类型："Blog" | "WebSite" | "WebPage" | "CollectionPage"
        homeSchemaType: "Blog",
        // 自动生成 1200×630 OG 分享卡片；传入字符串可指定静态默认图（如 "/og-default.png"），设为 false 禁用
        ogImage: true
        // 可选站点所有权验证 meta，按 <meta name> 键值对填写
        // verification: { "google-site-verification": "..." }
      }
    })
  ]
})
