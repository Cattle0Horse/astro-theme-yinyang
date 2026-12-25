# 内容、构建管道与主题分发契约

本文档定义集合 schema、草稿拦截、公开 URL、静态发现协议、OG 卡片、Markdown/旁注构建管道、附件处理、字体分片与主题包分发契约。视觉变量与排版归属 [design-system.md](design-system.md)，浏览器阅读交互归属 [reading-and-navigation.md](reading-and-navigation.md)，Notes 时间线交互归属 [notes-timeline.md](notes-timeline.md)。

## 集合与草稿拦截

- `src/collections.ts` 定义 `posts` 与 `notes` 两个集合，演示站和 `starter/` 通过 `src/content.config.ts` 加载同一套集合定义。
  - `posts` 匹配 `src/content/posts/**/index.md`（支持多级目录），必填 `title`、`date`，可选 `updated`、`tags`、`draft`、`lang`、`description`、`toc`（默认 `true`）、`ai`（`none | assisted | generated`）、`cover`、`coverAlt`、`priorityImage`（默认 `false`）。
  - `notes` 匹配 `src/content/notes/YYYY-MM/NNN.md`（月份 `01`–`12`），必填 `date`，`title` 可省略，额外支持 `source`（字符串或字符串数组，支持 Markdown 链接、纯 URL 与纯文本；纯 URL 来源对 X/Twitter、Bluesky、Instagram、Telegram、GitHub/GitLab/Codeberg、Reddit、Hugging Face、YouTube、Substack、知乎、微博、V2EX、LinkedIn 等多作者平台及通用 `/@author` 路径提取作者标识，保留路径与无作者 URL 回退域名），其余可选字段与 `posts` 共用（不含 `priorityImage`）。
- **纯日期与带时区时间戳**：`YYYY-MM-DD` 保留原始日历日期，不做时区换算；带时区偏移的 ISO 时间戳统一按站点 `timeZone`（默认 `Asia/Shanghai`）显示和按月/按日分组。
- **同步阶段拦截草稿**：自定义 `publishedGlob` loader 在集合同步阶段直接过滤并移除 `draft: true` 条目，使草稿及其独有本地 Markdown 图片不会进入 Astro 资源打包、公开页面、标签、搜索清单、RSS、Sitemap、LLMs 或 OG 卡片。

## 公开 URL、Feed 与站点发现协议

公开页面、静态端点与 Feed 共用 `src/core/publishing/content.ts` 的发布筛选与路径生成规则，根路径与子路径（`SITE_BASE`）使用同一套 `basePath()` 规则：

| 路径 | 内容与控制开关 |
| --- | --- |
| `/`、`/posts/<slug>/` | Blog 首页年表与文章详情页 |
| `/tags/`、`/tags/<tag>/` | Blog 标签索引与标签页 |
| `/notes/`、`/notes/YYYY-MM/`、`/notes/YYYY-MM/NNN/` | Notes 最新月份页、有公开短记的独立月份页与单条详情页（不生成空月份或旧页码主列表） |
| `/notes/tags/`、`/notes/tags/<tag>/`、`/notes/tags/<tag>/page/<n>/` | Notes 标签索引与分页（`postsPerPage` 接受正安全整数，无效值回退 `30`） |
| `/index.xml`、`/notes/index.xml`、`/rss.xsl` | Blog 与 Notes 独立的仅摘要 RSS，含 `<atom:link rel="self">` 并固定关联 `/rss.xsl` 样式表 |
| `/robots.txt` | `robots !== false` 时注入；默认屏蔽 `*/body.md` 与 `404-articles.json` 并声明 `sitemap.xml` |
| `/sitemap.xml` | `sitemap !== false` 时注入；`<lastmod>` 优先取条目 `updated` 否则取 `date`，列表/标签/月份取其内最新值 |
| `/llms.txt` | `llms !== false` 时注入；列出公开 Blog 条目、首页、标签与 Notes 入口（启用 `originalMarkdown` 时首页指向 `/index.md`，其余均指向对应 `.md`）、RSS 与 Sitemap |
| `/site.webmanifest`、`/logo.png`、`/favicon.ico` | `manifest !== false` 时注入 webmanifest；未自定义 `favicon` 时注入默认 `/logo.png` 与 `/favicon.ico` |
| `/og/site.png`、`/og/posts/<slug>.png`、`/og/notes/<month>/<id>.png` | `seo.ogImage === true`（默认）时注入，生成 1200×630 PNG 分享卡片；显式 `cover` 始终优先 |
| `/404`、`/404-articles.json` | 404 页面与互动场景使用的公开文章索引 |
| `/[section]/[...asset]` | 详情路径对应的 `<id>.md`、详情目录下的 `body.md` 与已引用非 Markdown 附件 |
| `/index.md`、`/*.md` | `originalMarkdown !== false` 时注入；为 `/`（`/index.md`）、`/tags/`（`/tags.md`）、`/tags/<tag>/`（`/tags/<tag>.md`）、`/notes/`（`/notes.md`）、`/notes/YYYY-MM/`（`/notes/YYYY-MM.md`）、`/notes/tags/`（`/notes/tags.md`）、`/notes/tags/<tag>/`（`/notes/tags/<tag>.md`）与 `/notes/tags/<tag>/page/<n>/`（`n >= 2`，`/notes/tags/<tag>/page/<n>.md`）生成面向 AI 阅读的 Markdown 索引页 |

- **条件路由注入**：`robots`、`sitemap`、`llms`、`manifest`、`favicon`、`originalMarkdown` 与 `seo.ogImage` 关闭或自定义时不注入对应路由，避免与消费站 `public/` 或 `src/pages/` 下的自定义文件冲突。
- **标签路由编码**：标签路由参数使用未编码 ID，生成链接时仅编码单个路径段；无法由 slugger 生成有效路径段（如纯特殊符号或以 `.` 结尾）的标签使用带 `~` 前缀的 SHA-256 稳定哈希。
- **社交元数据、Markdown 发现与 JSON-LD**：`SiteLayout.astro` 输出完整 Open Graph（含 `og:image:alt`、有 `updated` 时输出 `article:modified_time`）、Twitter Card（含 `twitter:image:alt`）、可选站点验证标签（`seo.verification`）与可扩展 JSON-LD（支持 `homeSchemaType` 与页面 `schemaType`，有 `updated` 时输出 `dateModified`），并提供 `<slot name="head" />` 供自定义页面追加 `<head>` 标签；传入 `markdownHref` 时输出 `<link rel="alternate" type="text/markdown; charset=utf-8" title="... — Markdown">`，启用 `llms` 且非 404 页时输出 `<link rel="alternate" type="text/plain" title="... — llms.txt" href=".../llms.txt">`；404 页输出 `noindex`，省略 JSON-LD、Twitter Card、LLMs 发现标签与默认 OG 图。

## Markdown、旁注、附件与原文输出

- **Unified 处理链**：关闭 SmartyPants 自动标点转换，保留作者输入的直引号、连字符与省略点；Shiki 负责代码高亮（`github-light-high-contrast` / `github-dark-high-contrast`，排除 `math` 与 `plaintext`），KaTeX（含 `mhchem`）负责公式渲染；KaTeX CSS 在 Vite `transform` 阶段剥离非 WOFF2 字体来源。
- **正文旁注（`remarkSidenotes`）**：配对正文中的 `<!-- sidenote:键 -->...<!-- /sidenote:键 -->` 与同键 `:::sidenote{#键}` 块；每个键必须同时具备起止标记与非空定义，配对失败时保留正文并报告源码位置。重叠选区可关联多个键；每条旁注仅渲染一份正文，静态输出采用 `<details>` 与 `<summary>`。旁注内标题不进入文章目录；锚点重名时保留正文锚点并同步重写旁注内部链接。正文与旁注共享条目末尾的脚注列表和编号，每个 `[^id]` 在所属条目内定义一次即可互相引用。
- **正文后处理与缓存（`features/reading/shell/markup.server.ts`、`core/publishing/entry-render.ts`）**：
  - `ReadingEntries.astro` 在页面布局渲染前准备正文，生产构建期按条目 ID、嵌入模式与首图优先级缓存渲染结果；旧缓存中的表格外层包装先还原为纯 `<table>` 再按当前规则生成控件；
  - 同页嵌入多条 Note 时，正文元素 ID、`for`、`name` 与页内锚点均按条目作用域限定前缀，避免冲突；
  - 构建期生成代码块工具栏/15 行折叠按钮、表格 Markdown 复制控件、块级公式复制控件（直接读取 KaTeX `application/x-tex` 注释作为源文）与脚注回跳分句标记；
  - 阅读控件图标汇总为每页一份 SVG 精灵表（`ReadingSprite.astro`），Morphicons 形变路径在构建期通过 `virtual:yinyang-morph-icons` 预编译；
  - 含汉字的中文标题（Blog/Notes 条目标题、正文 `h1`–`h6` 与桌面目录项）在构建期用 BudouX 插入可换行位置，原始纯文本继续用于搜索、链接与复制。
- **原文与附件发布**：
  - 启用 `originalMarkdown`（默认 `true`，支持 `boolean | { frontmatter?: boolean; indexNotice?: boolean | string }`）时，详情页输出平级发布版 `<slug>.md` / `<id>.md`（首页为 `/index.md`）并在详情目录保留纯正文 `body.md`：`frontmatter` 默认 `true`（自动补齐缺省的 `author` 与 `canonical`，设为 `false` 保留原 frontmatter）；`indexNotice` 默认 `true`（启用 `llms` 时在正文前附带指向 `/llms.txt` 的 `Site Index` 引导块，设为 `false` 不注入，传入非空字符串可自定义引导 Markdown 并支持 `{llmsUrl}` 占位符）；发布版 `.md` 自动将已发布本地附件的相对引用（Markdown 链接/图片/引用定义、内联 HTML/SVG 资源属性与 frontmatter `cover`）改写为相对当前 `.md` 的 `./<末级路径段>/<附件路径>`，跳过代码块、行内代码与非附件链接；所有公开列表、标签、月份与分页路径同样输出对应 `.md` 索引（启用 `llms` 时均附带 `llms.txt` 链接）并在 HTML `<head>` 中声明 `<link rel="alternate" type="text/markdown; charset=utf-8">`；正文复制按钮仅在点击后请求同路径 `body.md`；
  - 附件发布严格限定为已发表条目正文或封面引用、且位于条目目录内的非 Markdown 文件；嵌入列表的 Note 仍以其详情 URL 解析相对附件路径；
  - 生产构建中发布的 PNG/JPEG 附件经 `sharp` 无损/高质压缩，仅在压缩后体积严格更小时替换原字节；
  - Astro 为本地 Markdown 图片生成响应尺寸（`constrained`，断点 `400/800/1200/1600`），保留首图 `priorityImage` 优先级；可预览独立图片使用普通链接，已发布附件原图优先作为预览目标。

## 构建期字体裁剪与 OG 卡片

- **画布与首绘**：`canvas.css` 与压缩后的外观启动脚本内联于 `<head>`，早于外部样式执行。
- **界面字体（OPPO Sans）**：优先使用本机 OPPO Sans；生产构建按全站实际渲染文字与字重（400/500/600–700）裁剪输出 `fonts/ui.css`，排除仅用于无障碍播报的 `aria-label`，`.reading` 内使用界面字体的 `<figcaption>`、代码工具栏/折叠按钮、脚注角标与 `<template>` 重试提示均按界面字体归类；标签、来源、目录、条目名、图片说明、栏目主标题与 404 文案按 `unicode-range` 分片。
- **代码字体（Fira Code）**：生产构建按全站代码块实际用字裁剪并带 `unicode-range` 输出 `fonts/code.css`，仅在含 `<code>`/`<pre>` 的阅读页声明（Notes 动态续载月份含代码时同步挂载）；开发环境使用原始可变字体。
- **阅读字体（霞鹜文楷 GB）**：生产构建分别收集 Blog 文章与 Notes 的常规正文（400）与标题/加粗（500–700）实际用字，按对应字重原始分片并行裁剪，合并连续码点区间并以内容哈希命名复用缓存，输出 `fonts/reading.css`（文章异步加载）与 `fonts/notes.css`（Notes 头部声明）；开发环境使用原始分片。
- **加载策略**：全站字体统一使用 `font-display: swap`，先以回退字体绘制并在加载完成后替换。
- **自动 OG 卡片（`og-image.ts`）**：构建期通过 `satori` 与 `@resvg/resvg-js` 使用裁剪为 `sfnt` 的 OPPO Sans 生成 1200×630 PNG；`SiteLayout.astro` 与 `EntryPage.astro` 为自动生成的 OG 图 URL 附加基于卡片内容与配色计算的 `?v=<10位哈希>` 版本参数，并自动补充 `og:image:alt`、`twitter:image:alt`、`og:image:width`、`og:image:height`、`og:image:type`。
- **内容寻址构建缓存（`build-cache.ts`）**：生产构建期将附件图片压缩结果、字体分片子集与自动 OG 卡片按输入内容哈希持久化到 Astro `cacheDir` 下的 `yinyang-assets/`、`yinyang-fonts/` 与 `yinyang-og/` 目录，并在每次构建时清理 `yinyang-fonts/` 与 `yinyang-og/` 中未被引用的过期缓存文件；当全部 OG 卡片命中缓存时跳过 OG 字体加载与裁剪。

## 主题包与站点模板分发

- `package.json` 导出三条稳定入口：`.`（`./src/integration.ts`）、`./collections`（`./src/collections.ts`）、`./layout`（`./src/layouts/SiteLayout.astro`），`files` 白名单明确限定仅随包发布 `src/` 下主题运行所需目录与入口文件。
- 消费者建站（`starter/`）与主题更新均直接指向 GitHub `main` 分支，支持无版本变更时通过 `pnpm update astro-theme-yinyang` 同步最新提交。
- 自定义标签页图标由消费站 `public/` 原样发布；导航自定义 SVG 属于构建输入，查找顺序固定为消费站 `src/assets/icons/` → `assets/icons/`（兼容 Hugo 迁移）→ 主题内置 Lucide 图标，构建期以 `currentColor` 内联至页头。
- `astro.config.ts` 中 `trailingSlash` 在 `dev`/`preview` 使用 `ignore`、在 `build` 使用 `always`（配合 `build.format: 'directory'`），确保本地预览正确转发静态资源与缺失路径到 404，同时生产目录 URL 统一尾斜杠。
