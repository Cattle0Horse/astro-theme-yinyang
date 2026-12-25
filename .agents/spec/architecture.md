# 架构与仓库面边界

本文档定义 `astro-theme-yinyang` 的仓库面与发包白名单边界、`src/` 混合垂直切片结构（`routes/`、`layouts/`、`core/`、`features/`）、单向依赖与构建/浏览器隔离规则、核心依赖归属及刻意不做清单。内容发布与构建管道归属 [content-and-publishing.md](content-and-publishing.md)，视觉与动效系统归属 [design-system.md](design-system.md)，阅读与导航交互归属 [reading-and-navigation.md](reading-and-navigation.md)，Notes 时间线契约归属 [notes-timeline.md](notes-timeline.md)。

## 仓库面划分

| 路径 | 职责 | 排除项 | 随 npm/Git 主题包分发 |
| --- | --- | --- | --- |
| `src/`（除 `src/content/` 与 `src/content.config.ts`） | 主题集成、集合定义、配置归一化、路由、布局、共享内核（`core/`）、垂直特性（`features/`）、样式与静态图标 | 演示站内容、私有 `.agents/` 资产、测试夹具 | 是（由 `package.json` `files` 显式声明） |
| `src/content/`、`src/content.config.ts`、`astro.config.ts`、`public/` | 主题仓库内置演示站与回归样本内容 | 随包分发至消费站 | 否 |
| `starter/` | `pnpm create astro@latest --template Cattle0Horse/astro-theme-yinyang/starter` 消费者建站模板 | 演示站测试内容与私有护栏 | 仅作为模板目录被拉取 |
| `tests/`、`playwright.config.ts`、`lychee.toml` | 静态输出单测、Playwright 浏览器回归与消费站分发验收 | 产品运行时代码与发包内容 | 否 |
| `README.md`、`LICENSE` | 面向主题使用者的安装、配置、写作与构建文档及 MIT 许可 | 内部架构契约与开发工作流 | 是（包元数据自带） |
| `.agents/development.md` | 全仓共有工程原则、命名与注释、测试策略、四级决策落点与命令流程 | 具体领域行为契约与模块实现细节 | 否 |
| `.agents/spec/` | 按改动面正交划分的现行架构、设计与行为契约 | 草案、讨论过程、待办列表与历史流水账 | 否 |
| `.agents/decisions/` | 跨模块架构权衡、否决方案与客观重审触发条件 | 日常现行规范与行级微决策 | 否 |
| `.agents/skills/`、`.agents/scripts/` | Agent 按需操作技能（含上游 `modern-web-guidance`）与私有护栏/验证路由脚本 | 产品运行时依赖与发包内容 | 否 |
| `justfile`、`prek.toml`、`.rumdl.toml`、`.oxfmtrc.json`、`.oxlintrc.json` | 跨平台任务入口、本地 Git Hook 与格式/检查配置 | 主题发包产物 | 否 |

## `src/` 混合垂直切片结构

`src/` 保留 Astro 顶层路由/布局直觉，底层分为共享内核（`core/`）与 6 个零互调垂直特性（`features/`），以目录路径与文件后缀（`*.server.ts`、`*.markdown.ts`、`*.inline.ts`）双重编码业务边界与运行环境边界：

```text
src/
  integration.ts          Astro 集成入口：路由注入、Vite/Markdown 插件与构建期钩子
  collections.ts          Astro Content Collections schema 与草稿同步拦截 loader
  site.config.ts          ThemeOptions 声明、默认值与归一化站点配置（无本地导入）
  content.config.ts       演示站集合入口（加载 collections.ts）
  inline-reading.d.ts     Vite 虚拟模块与 ?inline-reading 类型声明

  routes/                 Astro 静态页面路由与数据/媒体端点（顶层入口）
  layouts/                整页布局壳、ClientRouter 换页编排与跨特性总装层
    SiteLayout.astro      全站页面壳（对外 ./layout 导出）
    ReadingEntries.astro  正文渲染、生产缓存与阅读脚本编排壳
    EntryPage.astro       Blog / Notes 详情页模板
    TagIndex.astro        Blog / Notes 标签索引页模板
    NoteTimeline.astro    Notes 按月时间线页面模板
    NoteTagPage.astro     Notes 标签分页模板
    entry-transition.ts   Astro 换页时序、跨部署资源检测与加载状态编排
    entry-motion.ts       共享元素 View Transition 快照、入场动效与输入打断
    reading-loader.ts     按页面 DOM 特征异步加载各阅读特性（组合根）

  core/                   共享内核（严禁反向依赖 features/、layouts/ 或 routes/）
    runtime/              纯浏览器微内核（零 Node/构建依赖）：protocol.ts、scope.ts、signals.ts、feature-registry.ts、history.ts、scroll.ts、loading.ts
    publishing/           构建期全站发布引擎：content.ts、content-format.ts、attachments.ts、entry-render.ts、markdown-pages.ts、budoux.ts、build-fonts.ts、edit-page.ts、icons.ts、inline-reading.ts、morph-icons-plugin.ts、og-image.ts、static-output.ts
    markdown/             通用纯 remark/rehype AST 与 Markdown 源文处理（零 node:*、零 DOM、零 astro:content）：article-links.ts、entry-source.ts、legacy-math.ts、resources.ts、tables.ts
    ui/                   跨特性基础原子组件与全局微交互：IconButton.astro、LucideIcon.astro、EntryTags.astro、EntryTitle.astro、controls.css、link-underline.ts、scroll-fade.ts、soft-drag.ts、tooltip.ts

  features/               6 个垂直业务切片（平级严禁互相导入）
    appearance/           外观偏好：Appearance.astro、appearance.css、store.ts、boot.inline.ts、controls.ts、icon.ts、font-preview-layout.ts
    header/               页头与导航：SiteHeader.astro、site-header.css、HeaderNavigationLinks.astro、navigation.server.ts、menu.ts
    blog/                 Blog 专属归档视图：PostTimeline.astro
    notes/                Notes 按月时间线：NoteEntry.astro、NoteSources.astro、sources.server.ts、notes.css、month-*、stream.ts、views.ts、viewport.ts、place.ts、preview.ts、motion.ts、view-icons.ts、boot.inline.ts
    not-found/            互动 404：not-found.ts、boot.inline.ts、catalog.ts、scene.ts、scene-runtime.ts、scene.css、scenes/*
    reading/              正文阅读域（两级切分，构建期 *.server.ts / *.markdown.ts 与浏览器脚本同域共置）
      shell/              ArticleBody.astro、CopyText.astro、ReadingScripts.astro、ReadingSprite.astro、markup.server.ts、icons.server.ts、reading.markdown.ts
      code/               markup.server.ts、code-block.ts、code-fold.inline.ts、actions.ts、copy-state.ts、copy-icon.ts、math-selection.ts
      toc/                ArticleToc.astro、article-toc.css、article-toc.ts、ReadingScrollControls.astro、reading-scroll-controls.css、scroll-controls.ts、scroll-icon.ts、heading-feedback.ts
      sidenotes/          sidenotes.markdown.ts、reader.ts、rail.ts、dialog.ts、rail.inline.ts
      images/             markup.server.ts、reader.ts、zoom.ts、zoom-trigger.ts、retry.inline.ts
      annotations/        footnote-markup.server.ts、contour.ts、outline.ts、footnote-feedback.ts

  styles/                 全局、阅读、打印、字体与画布 CSS
  assets/                 内置静态资源（logo.png）
```

## 单向依赖与运行时隔离规则

所有源码模块构成严格单向无环 DAG，由 `.agents/scripts/check-boundaries.mjs` 静态强制检查（接入 `pnpm check` 与提交前钩子）：

- **层级与特性单向性**：
  - `routes/` → `layouts/`、`features/`、`core/`、`site.config.ts`、`assets/`、`styles/`；
  - `layouts/` → `features/`、`core/`、`site.config.ts`、`styles/`（禁止反向导入 `routes/`）；
  - `features/<name>/` → 仅同特性内部、`core/`、`site.config.ts`、`styles/`（**严禁平级特性互相导入 `features/<A> -> features/<B>`**，严禁反向导入 `layouts/` 或 `routes/`）；
  - `core/publishing/` → 仅 `core/publishing/`、`core/markdown/`、`site.config.ts`、`assets/`（严禁导入 `features/`、`core/runtime/`、`core/ui/`、`layouts/`、`routes/`）；
  - `core/markdown/` → 仅同级 `core/markdown/`（严禁导入其他本地层）；
  - `core/runtime/` → 仅同级 `core/runtime/`（严禁导入 `features/`、`core/publishing/`、`core/markdown/`、`core/ui/`）；
  - `core/ui/` → 仅 `core/ui/`、`core/runtime/`、`core/publishing/`（仅限 `.astro` 模板）、`site.config.ts`、`styles/`；
  - `integration.ts` → `core/publishing/`、`core/markdown/`、`features/`、`site.config.ts`；`collections.ts` 与 `site.config.ts` 不反向导入业务目录。
- **构建/浏览器运行时隔离与零 React 约束**：
  - 浏览器脚本（`core/runtime/`、`core/ui/*.ts`、`layouts/*.ts`、`features/**/*.ts` 中非 `*.server.ts`/`*.markdown.ts` 模块）严禁导入 `node:*`、构建专用包（`sharp`、`satori`、`@resvg/resvg-js`、`subset-font`、`budoux`、`rolldown`、`astro:content`、`@astrojs/rss`、`@astrojs/markdown-remark`）或构建期模块（`core/publishing/`、`*.server.ts`）；
  - 构建期模块（`core/publishing/`、`*.server.ts`）严禁导入浏览器端脚本；
  - Markdown AST 模块（`core/markdown/`、`*.markdown.ts`）严禁导入 `node:*`、`astro:content` 或非 Markdown 模块；
  - `src/` 严禁引入 `react`、`react-dom`、`@astrojs/react` 或 `lucide-react`；
  - 浏览器端跨模块事件（`CustomEvent`）与全局/文档注册表（`Symbol.for`）统一收口于 `src/core/runtime/protocol.ts`，禁止在其他浏览器脚本中散写原始字符串事件或符号键；
  - 经 `?inline-reading` 内联打包的启动脚本固定以 `.inline.ts` 结尾，其余本地 JS/TS 模块禁止无绑定副作用导入，统一通过显式 `install*()` 函数装配。
- **无环约束**：`src/` 内全部 `.ts`/`.tsx`/`.astro` 模块依赖（含类型导入与动态导入）严禁成环。
- **仓库面隔离**：`src/` 严禁导入 `.agents/` 或 `src/` 之外的本地文件；`src/core/` 与 `src/features/` 根目录不散落模块。
- **命名禁区**：`src/` 内禁止创建 `util`、`utils`、`helper`、`helpers`、`common`、`shared`、`manager` 目录或文件。

## 核心依赖归属

| 依赖 | 用途与归属边界 |
| --- | --- |
| `astro` + `@tailwindcss/vite` | 静态站点生成与 Tailwind v4 编译，入口归 `src/integration.ts` |
| `@astrojs/markdown-remark` + `remark-math` + `rehype-katex` + `mdast-*` + `hast-*` | 构建期 Markdown/数学/旁注/表格 AST 处理，归 `src/core/markdown/`、`src/core/publishing/` 与 `src/features/reading/` |
| `rolldown` | 构建期打包 `?inline-reading` 内联启动脚本与 `virtual:yinyang-morph-icons` 预编译模块，归 `src/core/publishing/` |
| `lucide` | 纯数据 SVG 图标定义，在构建期由 `src/core/publishing/icons.ts` 与 `src/core/ui/LucideIcon.astro` 序列化为静态 SVG |
| `subset-font` + `@zf-web-font/opposans` + `firacode` + `lxgw-wenkai-gb-web` | 生产构建期按全站实际用字裁剪字体子集，归 `src/core/publishing/build-fonts.ts` 与 `og-image.ts` |
| `satori` + `@resvg/resvg-js` + `sharp` | 构建期 1200×630 OG PNG 卡片生成与附件图片压缩，归 `src/core/publishing/og-image.ts` 与 `static-output.ts` |
| `budoux` | 构建期中文标题可换行切分，归 `src/core/publishing/budoux.ts` |
| `@preact/signals-core` + `morphicons` + `photoswipe` | 浏览器端细粒度响应式状态同步（归 `src/core/runtime/signals.ts`）、图标形变动画与独立图片放大预览，归 `src/core/` 与 `src/features/` |

## 刻意不做清单

- **固定纯静态输出**：不引入服务端运行时、SSR 适配器或需要独立后端接口的动态路由；Notes 时间线直接复用静态月份 HTML，不另建 JSON 数据接口。
- **统一动效口径，不做 `prefers-reduced-motion` 分支**：全站 CSS、客户端脚本与构建产物保持统一动效体验，不提供按系统偏好降级动效的分支逻辑。
- **不做第三方运行期外部服务依赖**：字体、图标、公式样式、搜索/404 索引与分享卡片全部自托管于静态产物，不在页面运行期请求第三方 CDN。
- **不引入重型客户端 UI/状态框架**：主题本身零 React/Vue 等虚拟 DOM 框架依赖；交互采用原生 DOM、生命周期作用域（`createScope`）、`@preact/signals-core` 细粒度响应式原语与按需加载的轻量 TypeScript 模块。
- **不维护历史 URL 兼容层**：Notes 主列表只输出 `/notes/` 与有内容的 `/notes/YYYY-MM/`，不保留旧页码列表路径。
