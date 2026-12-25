---
status: accepted
supersedes: 0002-path-encoded-src-layering.md
scope: architecture
summary: src/ 保留 Astro 顶层 routes/layouts/styles，并将业务与底座重组为 core/ 与垂直隔离的 features/，以路径加后缀静态强制运行域与零跨特性耦合
---

# 0011: Astro 混合垂直切片（`core/` + `features/`）与运行域隔离

## 结论

`src/` 保持对外契约与 Astro 顶层直觉不变（根入口 `integration.ts` / `collections.ts` / `site.config.ts` 以及 `routes/`、`layouts/`、`styles/`、`assets/`），将业务代码与共享底座重组为单向无环的 **`routes/ → layouts/ → features/ → core/`** 分层：

- **`core/`（共享内核，严禁反向依赖 `features/`、`layouts/` 或 `routes/`）**：按运行面分为 `publishing/`（构建期全站发布引擎）、`markdown/`（纯 AST 通用转换）、`runtime/`（浏览器协议/作用域/Signals/注册表/历史/滚动/加载底座）与 `ui/`（跨特性基础原子与全局微交互）。
- **`features/`（6 个垂直业务域：`appearance/`、`header/`、`blog/`、`reading/`、`notes/`、`not-found/`）**：平级特性严禁互相直接导入；组件组合统一经 `layouts/` 的 `<slot />` 完成，动态片段预备经 `core/runtime/feature-registry.ts` 依赖倒置注册；正文阅读域 `features/reading/` 内部再按 `shell/`、`code/`、`toc/`、`sidenotes/`、`images/`、`annotations/` 两级切分。
- **双维度静态护栏（`.agents/scripts/check-boundaries.mjs`）**：同时强制业务单向依赖与运行环境隔离——特性内构建期模块固定使用 `*.server.ts`、纯 AST 插件使用 `*.markdown.ts`、内联 IIFE 启动脚本使用 `*.inline.ts`，静态拦截浏览器脚本导入构建期模块或 Node 包、拦截 `core/` 反向依赖 `features/`、拦截平级 `features/*` 互调及无绑定本地副作用导入。

## 否决的方案

- **继续维持 `components/` + `lib/{server,client,markdown}/` 纯水平技术分层**：同一阅读特性（如旁注、图片、代码块）的构建期 `data-*` 标记与浏览器端消费代码被迫分离在 3~4 个技术目录中；同时 `feature-loader.ts`、`markup.ts` 等组合根混在底层 `lib/` 中，且 `components/` 内部无法对平级特性施加零互调门禁。
- **照搬后端 `src/app/` + `domain/usecase/adapter` 模板**：额外增加一层 `src/app/` 嵌套违背 Astro 顶层路由/布局习惯并破坏 `./layout` 导出路径；博客静态主题无多数据源倒置需求，硬造仓储接口徒增样板。
- **将 `features/reading/` 的 6 个子能力全部平铺为顶级特性目录**：`math-selection`、`heading-feedback` 等微型增强与 `notes`、`not-found` 粒度悬殊，且共享同一 `.reading` 宿主容器、SVG 精灵表与 `150ms` 换页预算，两级抽象（一级 6 个业务域 + `reading/` 下 6 个子能力）认知负荷更低。

## 重审触发条件

- `features/reading/` 下任一子能力成长为需要独立路由、独立配置命名空间或独立生命周期编排的产品线（如独立图库站或独立批注系统），届时应从 `features/reading/` 提升为顶层特性目录；
- `features/` 顶层业务域超过 12 个导致平级目录难以浏览，需要按一级产品线二次分组时。
