# YinYang Astro

用 Astro、React、TypeScript 和 Tailwind CSS 构建的静态 Blog 与 Notes。

## 创建自己的站点

pnpm，从 GitHub 的 `main` 分支创建站点。

```sh
pnpm create astro@latest my-blog --template Cattle0Horse/astro-theme-yinyang/starter
cd my-blog
pnpm dev
```

在 `astro.config.ts` 的 `yinyang()` 中设置标题、描述和作者。

### 导航

默认导航为 Blog、Notes、Tags 和 RSS。设置 `navigation` 后，桌面页头和手机菜单按数组顺序显示自定义链接。`navigation: []` 会隐藏导航。

```ts
yinyang({
  navigation: [
    { label: "Blog", href: "/", icon: "home", section: "/posts/" },
    { label: "Notes", href: "/notes/", icon: "src/assets/icons/notebook.svg", section: "/notes/" },
    { label: "Projects", href: "https://example.com/projects", icon: "link" }
  ]
})
```

站内 `href` 以 `/` 开头，构建时自动加上 Astro 的 `base`。外链使用完整的 HTTP 或 HTTPS URL。`section` 可选，用于高亮对应栏目。精确匹配优先，其次选最具体的栏目。

`icon` 可用内置名称 `home`、`notes`、`tags`、`rss`、`link`、`file`、`tag` 和 `image`。自定义 SVG 放到 `src/assets/icons/`，可填写 `notebook` 或 `src/assets/icons/notebook.svg`。从 Hugo 迁移的站点也可沿用根目录的 `assets/icons/`。按名称查找时，优先使用 `src/assets/icons/`，其次是 `assets/icons/`，最后是主题内置图标。图标在构建期内联，使用 `currentColor` 可跟随文字颜色。省略 `icon` 或找不到对应图标时显示文字链接。

### 404 场景与配色

- `notFound.available` 选择 404 场景。省略时启用全部场景，设为 `[]` 时只显示静态 404。可用场景有 `sleep`、`black-hole`、`flashlight`、`receipt`、`constellation`、`puzzle`、`terminal`、`channel`、`cat` 和 `draw-home`。`flashlight`、`constellation` 和 `terminal` 仅在宽屏显示。无效的名称会被忽略，当前设备没有可用场景时显示静态 404。
- `colorScheme.available` 按顺序选择 `indigo`、`violet`、`teal`、`amber`、`rose` 和 `graphite` 中的配色。空数组使用全部配色。`colorScheme.default` 指定默认配色，缺省为靛蓝。默认配色不在可用列表时使用列表的第一项。
- `colorScheme.allowUserChoice` 默认为 `true`。设为 `false` 后隐藏配色选择并固定为站点默认配色。

### 站点能力与自定义页面

以下能力默认开启，均可在 `yinyang()` 中关闭或自定义，关闭后不会注入对应路由，便于改用 `public/` 或 `src/pages/` 下的自定义文件：

- `robots`：`true | false | { disallow?: string[]; extra?: string }`。默认生成 `/robots.txt`，禁止抓取 `*/body.md` 和 `404-articles.json`，并声明 `sitemap.xml`。
- `sitemap`：默认为 `true`，生成带 `<lastmod>` 的 `/sitemap.xml`。
- `originalMarkdown`：`true | false | { frontmatter?: boolean; indexNotice?: boolean | string }`，默认为 `true`。为文章与短记详情页输出对应 `.md`（如 `/posts/<slug>.md`、`/notes/YYYY-MM/NNN.md`），同时为首页（`/index.md`）、标签（`/tags.md`、`/tags/<tag>.md`）、Notes（`/notes.md`）、月份归档（`/notes/YYYY-MM.md`）与分页路径生成 `.md` 索引，并在页面 `<head>` 中声明 `<link rel="alternate" type="text/markdown; charset=utf-8">`。详情页 `.md` 会将已发布本地附件的相对路径改写为 `./<末级目录名>/<附件路径>` 以保持相对链接可用。
  - `frontmatter` 默认为 `true`，为详情页 `.md` 自动补齐缺省的 `author` 与 `canonical`；设为 `false` 保留原始 frontmatter。
  - `indexNotice` 默认为 `true`，在启用 `llms` 时于详情页正文前插入指向 `/llms.txt` 的站点索引引导；设为 `false` 不插入；传入字符串可自定义引导文案（支持 `{llmsUrl}` 占位符）。
- `llms`：默认为 `true`，生成 `/llms.txt`，列出 Blog 条目与各栏目入口（启用 `originalMarkdown` 时均指向对应 `.md`），以及 RSS 与 Sitemap，并在页面 `<head>` 中输出 `<link rel="alternate" type="text/plain" title="... — llms.txt">`（404 页除外）。
- `manifest`：默认为 `true`，生成 `/site.webmanifest`，并在 `<head>` 输出 `theme-color` 与 `apple-touch-icon`。
- `appleTouchIcon`：可选，用于自定义苹果主屏幕图标路径（默认在 `favicon` 为 PNG 时自动复用）。未自定义 `favicon` 时默认生成 `/favicon.ico`。
- `seo`：`{ homeSchemaType?: "WebSite" | "Blog" | "WebPage" | "CollectionPage"; ogImage?: boolean | string; verification?: Record<string, string> }`。默认输出完整 Open Graph、Twitter Card（含图片替代文本 `og:image:alt` / `twitter:image:alt`）与 JSON-LD（404 页不输出），并为无 `cover` 的页面自动生成带内容哈希参数的 1200×630 PNG 分享卡片；`ogImage` 传入字符串可指定静态默认图，设为 `false` 禁用自动生成；`verification` 可按 `<meta name>` 键值对输出站点所有权验证标签。

RSS（`/index.xml` 和 `/notes/index.xml`）固定内置 `<atom:link rel="self">` 并关联 `/rss.xsl` 样式表以改善浏览器直接访问体验。

需要添加独立静态页或自定义首页时，可从 `astro-theme-yinyang/layout` 导入 `SiteLayout` 复用页头、外观偏好、字体与 SEO 配置（可传入 `schemaType` 等属性，或通过 `slot="head"` 追加页面级 `<head>` 标签）。

## 主题仓库开发

使用 Node 24 和 pnpm。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

## 写作

- Blog 放在 `src/content/posts/<slug>/index.md`，支持多级目录。填写 `title` 和 `date`，`updated`、`description`、`tags`、`cover` 和 `coverAlt` 可选。
- Notes 放在 `src/content/notes/YYYY-MM/NNN.md`。填写 `date`，标题可省略，标签使用 `tags`，来源可写在 `source`，同样支持 `updated`、`cover` 和 `coverAlt`。
- `/notes/` 从最新月份开始连续阅读。可用 `/notes/YYYY-MM/` 分享某月，归档月份按 `date` 和站点时区确定。`postsPerPage` 仅影响 Notes 标签页。
- 可用 `lang` 声明标题与正文的语言，例如 `lang: en`。省略时继承站点语言。正文中的局部语言可继续用 HTML 的 `lang` 属性声明。
- 确认首张位图是首屏主要内容后，可在 Blog 条目中设置 `priorityImage: true`，让详情页提前请求这张图。
- 附件放在内容目录内，通过相对路径引用。草稿将 `draft` 设为 `true`。

### 正文旁注

```markdown
字节序描述了<!-- sidenote:字节序 -->多字节整数的排列顺序<!-- /sidenote:字节序 -->。

:::sidenote{#字节序}

大端序将**最高有效字节**放在前面。

:::
```

旁注块可以放在选区之前或之后，按文章内的键配对。键由字母或数字组成，支持中文和纯数字。块内可写普通 Markdown，脚注可在正文或旁注中定义和引用。

## 构建与检查

```sh
pnpm check
pnpm test
pnpm exec playwright install chromium
pnpm test:browser
```

`pnpm build` 生成可直接托管的静态目录 `dist/`。部署时用 `SITE_URL` 设置站点地址，子目录部署再用 `SITE_BASE` 设置路径，例如 `/blog-theme`。主题选项见 `src/site.config.ts` 的 `ThemeOptions`。

设置 `SITE_EDIT_REPOSITORY`（`owner/repo`）和可选的 `SITE_EDIT_BRANCH`（默认 `main`）后，所有详情页都会用 Astro 提供的源文件路径生成编辑按钮和文末纠错链接。GitHub Actions 默认提供 `GITHUB_REPOSITORY`，也可用于生成链接。

## LICENSE

[MIT](./LICENSE)
