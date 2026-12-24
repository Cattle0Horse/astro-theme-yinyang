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
  components/             可复用 Astro/React 视图组件与独立功能岛（不反向依赖 layouts/ 或 routes/）
    ui/                   共享按钮与复制图标静态骨架（CopyFeedback.ts、IconButton.ts、controls.css）
    notes/                Notes 单条视图与时间线客户端模块（NoteEntry.astro、note-stream.ts 等）
    not-found/            互动 404 场景编排与各独立场景组件
    *.astro / *.tsx / *.ts / *.css  页头、外观控件、正文壳、目录壳、标签与时间线视图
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
    client/               纯浏览器 / DOM 运行时层（零 node:*、零构建专用包、零 lib/server/、零 components/）
      appearance.ts / appearance-boot.client.ts   外观状态管理与首绘初始化
      article-toc.ts / reading-scroll-controls.ts / reading-scroll-icon.ts  目录与进度环控制器
      code-block.ts / copy-state.ts / copy-icon.ts / reading-actions.ts     代码块展开与复制反馈
      annotation-contour.ts / annotation-outline.ts / footnote-feedback.ts / heading-feedback.ts  圈选与跳转反馈
      sidenote-rail.ts / sidenote-dialog.ts / sidenotes-reader.ts           宽屏侧栏与窄屏锚定浮卡
      image-reader.ts / image-zoom.ts / image-zoom-trigger.ts               图片加载重试与 PhotoSwipe 预览
      math-selection.ts / scroll-fade.ts / link-underline.ts / soft-drag.ts 选区、渐隐、下划线与微滞拖拽
      reading-features.ts / reading-resources.ts / reading-history.ts / reading-scroll.ts / navigation-loading.ts
      reading-code.client.ts / reading-images.client.ts / reading-sidenotes.client.ts / reading-sidenotes-rail.client.ts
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
- **构建/浏览器运行时隔离**：
  - `src/lib/client/` 及所有浏览器端组件脚本严禁导入 `node:*` 模块或构建专用包（`sharp`、`satori`、`@resvg/resvg-js`、`subset-font`、`budoux`、`rolldown`、`astro:content`、`@astrojs/rss`、`@astrojs/markdown-remark`、`react-dom/server`）；
  - `src/lib/markdown/` 严禁导入 `node:*` 或 `astro:content`。
- **无环约束**：`src/` 内全部 `.ts`/`.tsx`/`.astro` 模块依赖（含类型导入与动态导入）严禁成环。
- **仓库面隔离**：`src/` 严禁导入 `.agents/` 或 `src/` 之外的本地文件；`src/lib/` 根目录下不散落未归入 `server/`、`markdown/`、`client/` 的源码文件。
- **命名禁区**：`src/` 内禁止创建 `util`、`utils`、`helper`、`helpers`、`common`、`shared`、`manager` 目录或文件。

## 核心依赖归属

| 依赖 | 用途与归属边界 |
| --- | --- |
| `astro` + `@astrojs/react` + `@tailwindcss/vite` | 静态站点生成、按需 React island 与 Tailwind v4 编译，入口归 `src/integration.ts` |
| `@astrojs/markdown-remark` + `remark-math` + `rehype-katex` + `mdast-*` + `hast-*` | 构建期 Markdown/数学/旁注/表格 AST 处理，归 `src/lib/markdown/` 与 `src/lib/server/` |
| `rolldown` | 构建期打包 `?inline-reading` 内联启动脚本与 `virtual:yinyang-morph-icons` 预编译模块，归 `src/lib/server/` |
| `subset-font` + `@zf-web-font/opposans` + `firacode` + `lxgw-wenkai-gb-web` | 生产构建期按全站实际用字裁剪字体子集，归 `src/lib/server/build-fonts.ts` 与 `og-image.ts` |
| `satori` + `@resvg/resvg-js` + `sharp` | 构建期 1200×630 OG PNG 卡片生成与附件图片压缩，归 `src/lib/server/og-image.ts` 与 `static-output.ts` |
| `budoux` | 构建期中文标题可换行切分，归 `src/lib/server/budoux.ts` |
| `morphicons` + `photoswipe` | 浏览器端图标形变动画与独立图片放大预览，归 `src/lib/client/` 与 `src/components/` |

## 刻意不做清单

- **固定纯静态输出**：不引入服务端运行时、SSR 适配器或需要独立后端接口的动态路由；Notes 时间线直接复用静态月份 HTML，不另建 JSON 数据接口。
- **统一动效口径，不做 `prefers-reduced-motion` 分支**：全站 CSS、客户端脚本与构建产物保持统一动效体验，不提供按系统偏好降级动效的分支逻辑。
- **不做第三方运行期外部服务依赖**：字体、图标、公式样式、搜索/404 索引与分享卡片全部自托管于静态产物，不在页面运行期请求第三方 CDN。
- **不引入重型客户端状态框架**：除互动 404 场景外，交互优先采用原生 DOM/事件委托与按需加载的轻量 TypeScript 模块，不引入全局客户端路由或状态管理框架。
- **不维护历史 URL 兼容层**：Notes 主列表只输出 `/notes/` 与有内容的 `/notes/YYYY-MM/`，不保留旧页码列表路径。
