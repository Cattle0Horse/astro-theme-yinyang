---
status: superseded
superseded_by: 0011-astro-native-core-and-vertical-features.md
scope: architecture
summary: src/ 按路径编码为 routes、layouts、components、lib/{server,client}、lib/markdown 单向无环 DAG，物理隔离构建期与浏览器端依赖
---

# 0002: `src/` 路径编码分层与构建/浏览器依赖隔离

## 结论

`src/` 按路径直接表达运行时与架构边界：顶层入口为 `routes/` → `layouts/`（含全页布局壳与 `ClientRouter` 换页编排）→ `components/`（可复用视图组件与独立功能岛）→ `lib/server/`（构建期 Node/Astro/HAST 模块）与 `lib/client/`（纯浏览器 DOM 运行时模块）→ `lib/markdown/`（纯 remark/rehype AST 与 URL 解析模块）。整棵源码树不允许任何循环依赖、不允许跨层反向导入、不允许客户端模块引入 `node:*` 或构建专用包，且由 `.agents/scripts/check-boundaries.mjs` 静态强制拦截。

## 否决的方案

- **维持扁平 `src/lib/` 混合存放构建与浏览器脚本，靠文档约定隔离**：构建期与浏览器端模块混放易产生意外跨端导入（例如 HAST 标记模块引用浏览器 DOM 脚本常量或 `lib/` 反向依赖 `components/`），只能靠人工评审发现。
- **按业务领域把构建逻辑与客户端 DOM 脚本放在同一文件内靠 bundler tree-shaking 分离**：增加 Astro/Vite 双环境解析与 SSR 打包失误风险，且无法通过简单静态导入规则判定边界是否越界。

## 重审触发条件

- Astro 框架对组件与客户端模块组织引入新的强制目录约定，与当前 `layouts/`、`components/`、`lib/{server,client,markdown}/` 路径编码规则冲突；
- 出现大量真正需要构建期与浏览器端同时执行的纯同构领域逻辑（超过 5 个独立模块），使单独拆分纯同构子层（如 `lib/core/`）收益大于新增层级成本。
