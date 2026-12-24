# 架构与仓库面边界

本文档定义 `astro-theme-yinyang` 的仓库面与发包白名单边界、`src/` 路径编码分层结构、单向依赖与构建/浏览器隔离规则、核心依赖归属及刻意不做清单。内容发布与构建管道归属 [content-and-publishing.md](content-and-publishing.md)，视觉与动效系统归属 [design-system.md](design-system.md)，阅读与导航交互归属 [reading-and-navigation.md](reading-and-navigation.md)，Notes 时间线契约归属 [notes-timeline.md](notes-timeline.md)。

## 仓库面划分

| 路径 | 职责 | 排除项 | 随 npm/Git 主题包分发 |
| --- | --- | --- | --- |
| `src/`（除 `src/content/` 与 `src/content.config.ts`） | 主题集成、集合定义、配置归一化、路由、布局、组件、构建/Markdown/浏览器模块、样式与静态图标 | 演示站内容、私有 `.agents/` 资产、测试夹具 | 是（由 `package.json` `files` 显式声明） |
| `src/content/`、`src/content.config.ts`、`astro.config.ts`、`public/` | 主题仓库内置演示站与回归样本内容 | 随包分发至消费站 | 否 |
| `starter/` | `pnpm create astro@latest --template Cattle0Horse/astro-theme-yinyang/starter` 消费者建站模板 | 演示站测试内容与私有护栏 | 仅作为模板目录被拉取 |
| `tests/`、`playwright.config.ts`、`lychee.toml` | 静态输出单测、Playwright 浏览器回归与消费站分发验收 | 产品运行时代码与发包内容 | 否 |
| `README.md`、`LICENSE` | 面向主题使用者的安装、配置、写作与构建文档及 MIT 许可 | 内部架构契约与开发工作流 | 是（包元数据自带） |
| `.agents/development.md` | 全仓共有工程原则、命名与注释、测试策略、四级决策落点与命令流程 | 具体领域行为契约与模块实现细节 | 否 |
| `.agents/spec/` | 按改动面正交划分的现行架构、设计与行为契约 | 草案、讨论过程、待办列表与历史流水账 | 否 |
| `.agents/decisions/` | 跨模块架构权衡、否决方案与客观重审触发条件 | 日常现行规范与行级微决策 | 否 |
| `.agents/skills/`、`.agents/scripts/` | Agent 按需操作技能（含上游 `modern-web-guidance`）与私有护栏/验证路由脚本 | 产品运行时依赖与发包内容 | 否 |
| `justfile`、`prek.toml`、`.rumdl.toml`、`.oxfmtrc.json`、`.oxlintrc.json` | 跨平台任务入口、本地 Git Hook 与格式/检查配置 | 主题发包产物 | 否 |

## `src/` 路径编码分层结构

`src/` 通过目录路径直接编码构建期、页面壳、UI 组件与浏览器运行时的边界：

```text
src/
  integration.ts          Astro 集成入口：路由注入、Vite/Markdown 插件与构建期钩子
  collections.ts          Astro Content Collections schema 与草稿同步拦截 loader
  site.config.ts          ThemeOptions 声明、默认值与归一化站点配置（无本地导入）
  content.config.ts       演示站集合入口（加载 collections.ts）
  inline-reading.d.ts     Vite 虚拟模块与 ?inline-reading 类型声明

  routes/                 Astro 静态页面路由与数据/媒体端点（顶层入口）
  layouts/                整页布局壳与 ClientRouter 换页编排层
    SiteLayout.astro      全站页面壳（对外 ./layout 导出）
    ReadingEntries.astro  正文渲染、生产缓存与阅读脚本编排壳
    EntryPage.astro       Blog / Notes 详情页模板
    TagIndex.astro        Blog / Notes 标签索引页模板
    NoteTimeline.astro    Notes 按月时间线页面模板
    NoteTagPage.astro     Notes 标签分页模板
    entry-transition.ts   Astro 换页时序、跨部署资源检测与加载状态编排
    entry-motion.ts       共享元素 View Transition 快照、入场动效与输入打断
  components/             可复用 Astro 视图组件与按特性共置的功能目录（不反向依赖 layouts/ 或 routes/）
    appearance/           外观控件模板、样式与交互（Appearance.astro、appearance.css、controls.ts、icon.ts、font-preview-layout.ts）
    header/               页头模板、样式与导航解析（SiteHeader.astro、site-header.css、HeaderNavigationLinks.astro、navigation.ts、menu.ts）
    notes/                Notes 单条视图、来源与时间线引擎（NoteEntry.astro、NoteSources.astro、stream.ts、views.ts、boot.inline.ts 等）
    not-found/            互动 404 场景编排与 10 个独立纯 TS 场景模块（not-found.ts、boot.inline.ts、scene.ts、scenes/*.ts）
    ui/                   共享按钮骨架与控件样式（IconButton.astro、controls.css）
    *.astro / *.css       跨页阅读与条目展示壳（ArticleBody、ArticleToc、CopyText、EntryTags、EntryTitle、LucideIcon、PostTimeline、ReadingScripts、ReadingScrollControls、ReadingSprite）
  lib/
    server/               构建期 / Node / Astro Content / HAST 后处理层（不依赖 client/、components/、layouts/、routes/）
      attachments.ts      附件收集与路径映射
      budoux.ts           中文标题构建期可换行切分
      build-fonts.ts      OPPO Sans / Fira Code / 霞鹜文楷 GB 构建期按用字裁剪
      content.ts          公开条目排序、归档分组与路由 URL 生成
      content-format.ts   站点时区日期拆分、标签哈希 ID 与 basePath 拼接
      edit-page.ts        详情页编辑与 PR 纠错链接生成
      entry-render.ts     正文渲染结果生产缓存与 Notes 分组/速览判定
      footnote-markup.ts  脚注引用与回跳分句标记
      icons.ts            Lucide 纯 SVG 节点构建期序列化
      image-markup.ts     正文图片响应尺寸与预览链接封装
      inline-reading.ts   Rolldown IIFE 内联脚本插件（?inline-reading）
      markup.ts           正文 HAST 统一后处理管道
      morph-icons-plugin.ts  构建期 Morphicons 图标路径预编译虚拟模块插件
      og-image.ts         Satori + Resvg 自动 1200×630 PNG 分享卡片生成
      reading-icons.ts    阅读控件 SVG 精灵表图标定义
      reading-markup.ts   代码块（含 15 行折叠阈值）、表格与块级公式控件生成
      static-output.ts    RSS 输出、附件静态端点与 Sharp 无损/高质图片压缩
    markdown/             纯 remark/rehype AST 插件与资源 URL 解析层（零 node:*、零 DOM、零 astro:content）
      article-links.ts    相对链接归一化与同页作用域限定
      legacy-math.ts      历史数学公式语法兼容转换
      reading.ts          rehype 阅读结构规范化
      resources.ts        相对资源与 srcset URL 解析
      sidenotes.ts        正文旁注选区配对与 :::sidenote 块转换
      tables.ts           表格源文保留（用于复制 Markdown 表格）
    client/               纯浏览器 / DOM 运行时层，按领域子目录分组（零 node:*、零构建专用包、零 lib/server/、零 components/）
      runtime/            强类型事件/历史/注册表协议（protocol.ts）、生命周期作用域（scope.ts）、响应式信号出口（signals.ts）、按需挂载与加载（feature-registry.ts、feature-loader.ts）、历史/滚动/加载提示（history.ts、scroll.ts、loading.ts）
      appearance/         跨页外观状态 Store 与首绘内联启动（store.ts、boot.inline.ts）
      reading/            正文阅读控件与全局提示（code-block.ts、code-fold.inline.ts、actions.ts、copy-state.ts、copy-icon.ts、article-toc.ts、scroll-controls.ts、scroll-icon.ts、math-selection.ts、scroll-fade.ts、link-underline.ts、soft-drag.ts、tooltip.ts）
      sidenotes/          宽屏侧栏、窄屏锚定浮卡与内联回退（reader.ts、rail.ts、dialog.ts、rail.inline.ts）
      images/             图片加载重试与 PhotoSwipe 预览（reader.ts、zoom.ts、zoom-trigger.ts、retry.inline.ts）
      annotations/        脚注/标题跳转反馈与顺时针贴字圈选（contour.ts、outline.ts、footnote-feedback.ts、heading-feedback.ts）
  styles/                 全局、阅读、打印、字体与画布 CSS
  assets/                 内置静态资源（logo.png）
```

## 单向依赖与运行时隔离规则

所有源码模块构成严格单向无环 DAG，由 `.agents/scripts/check-boundaries.mjs` 静态强制检查（接入 `pnpm check` 与提交前钩子）：

- **层级单向性**：
  - `routes/` → `layouts/`、`components/`、`lib/server/`、`lib/markdown/`、`lib/client/`、`site.config.ts`；
  - `layouts/` → `components/`、`lib/server/`、`lib/markdown/`、`lib/client/`、`site.config.ts`（禁止反向导入 `routes/`）；
  - `components/` → `lib/server/`（仅限 `.astro` 与 SSR 辅助模块）、`lib/markdown/`、`lib/client/`、`site.config.ts`（禁止反向导入 `layouts/` 或 `routes/`）；
  - `lib/server/` → `lib/markdown/`、`site.config.ts`、`assets/`（禁止导入 `lib/client/`、`components/`、`layouts/`、`routes/`）；
  - `lib/markdown/` → 仅同级 `lib/markdown/` 与纯 Markdown/URL 依赖（禁止导入 `lib/server/`、`lib/client/`、`components/`、`layouts/`、`routes/`）；
  - `lib/client/` → 仅同级 `lib/client/` 与浏览器安全依赖（禁止导入 `lib/server/`、`lib/markdown/`、`components/`、`layouts/`、`routes/`）；
  - `integration.ts` → `lib/server/`、`lib/markdown/`、`site.config.ts`；`collections.ts` 与 `site.config.ts` 不反向导入业务目录。
- **构建/浏览器运行时隔离与零 React 约束**：
  - `src/lib/client/` 及所有浏览器端组件脚本严禁导入 `node:*` 模块或构建专用包（`sharp`、`satori`、`@resvg/resvg-js`、`subset-font`、`budoux`、`rolldown`、`astro:content`、`@astrojs/rss`、`@astrojs/markdown-remark`）；
  - `src/` 严禁引入 `react`、`react-dom`、`@astrojs/react` 或 `lucide-react`；
  - `src/lib/markdown/` 严禁导入 `node:*` 或 `astro:content`；
  - 浏览器端跨模块事件（`CustomEvent`）与全局/文档注册表（`Symbol.for`）统一收口于 `src/lib/client/runtime/protocol.ts`，禁止在其他浏览器脚本中散写原始字符串事件或符号键；
  - 经 `?inline-reading` 内联打包的启动脚本固定以 `.inline.ts` 结尾，其余本地 JS/TS 模块禁止无绑定副作用导入，统一通过显式 `install*()` 函数装配。
- **无环约束**：`src/` 内全部 `.ts`/`.tsx`/`.astro` 模块依赖（含类型导入与动态导入）严禁成环。
- **仓库面隔离**：`src/` 严禁导入 `.agents/` 或 `src/` 之外的本地文件；`src/lib/` 根目录与 `src/lib/client/` 根目录均不散落模块，须归入对应领域子目录。
- **命名禁区**：`src/` 内禁止创建 `util`、`utils`、`helper`、`helpers`、`common`、`shared`、`manager` 目录或文件。

## 核心依赖归属

| 依赖 | 用途与归属边界 |
| --- | --- |
| `astro` + `@tailwindcss/vite` | 静态站点生成与 Tailwind v4 编译，入口归 `src/integration.ts` |
| `@astrojs/markdown-remark` + `remark-math` + `rehype-katex` + `mdast-*` + `hast-*` | 构建期 Markdown/数学/旁注/表格 AST 处理，归 `src/lib/markdown/` 与 `src/lib/server/` |
| `rolldown` | 构建期打包 `?inline-reading` 内联启动脚本与 `virtual:yinyang-morph-icons` 预编译模块，归 `src/lib/server/` |
| `lucide` | 纯数据 SVG 图标定义，在构建期由 `src/lib/server/icons.ts` 与 `LucideIcon.astro` 序列化为静态 SVG |
| `subset-font` + `@zf-web-font/opposans` + `firacode` + `lxgw-wenkai-gb-web` | 生产构建期按全站实际用字裁剪字体子集，归 `src/lib/server/build-fonts.ts` 与 `og-image.ts` |
| `satori` + `@resvg/resvg-js` + `sharp` | 构建期 1200×630 OG PNG 卡片生成与附件图片压缩，归 `src/lib/server/og-image.ts` 与 `static-output.ts` |
| `budoux` | 构建期中文标题可换行切分，归 `src/lib/server/budoux.ts` |
| `@preact/signals-core` + `morphicons` + `photoswipe` | 浏览器端细粒度响应式状态同步（归 `src/lib/client/runtime/signals.ts`）、图标形变动画与独立图片放大预览，归 `src/lib/client/` 与 `src/components/` |

## 刻意不做清单

- **固定纯静态输出**：不引入服务端运行时、SSR 适配器或需要独立后端接口的动态路由；Notes 时间线直接复用静态月份 HTML，不另建 JSON 数据接口。
- **统一动效口径，不做 `prefers-reduced-motion` 分支**：全站 CSS、客户端脚本与构建产物保持统一动效体验，不提供按系统偏好降级动效的分支逻辑。
- **不做第三方运行期外部服务依赖**：字体、图标、公式样式、搜索/404 索引与分享卡片全部自托管于静态产物，不在页面运行期请求第三方 CDN。
- **不引入重型客户端 UI/状态框架**：主题本身零 React/Vue 等虚拟 DOM 框架依赖；交互采用原生 DOM、生命周期作用域（`createScope`）、`@preact/signals-core` 细粒度响应式原语与按需加载的轻量 TypeScript 模块。
- **不维护历史 URL 兼容层**：Notes 主列表只输出 `/notes/` 与有内容的 `/notes/YYYY-MM/`，不保留旧页码列表路径。
