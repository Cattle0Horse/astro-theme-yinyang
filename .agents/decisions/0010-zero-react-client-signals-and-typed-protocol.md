---
status: accepted
scope: architecture
summary: 全仓移除 React 运行时与 peer 依赖，浏览器端采用统一生命周期作用域、强类型协议与 Signals 细粒度响应式状态管理
---

## 结论

- 主题全仓不引入 `react`、`react-dom`、`@astrojs/react` 与 `lucide-react`：构建期图标改用纯数据 `lucide` SVG 序列化（`src/lib/server/icons.ts` + `LucideIcon.astro`），`CopyText` 与 `IconButton` 均为原生 `.astro` 静态组件，互动 404 的 10 个场景与控制器改为纯 TypeScript 动态加载模块；消费站 `starter/` 与 `package.json` 的 `peerDependencies` 仅保留 `astro`。
- `src/lib/client/` 按内聚领域拆分为子目录（`runtime/`、`appearance/`、`reading/`、`sidenotes/`、`images/`、`annotations/`），`src/components/` 按特性目录共置（`appearance/`、`header/`、`notes/`、`not-found/`、`ui/`），根目录不散落领域模块；内联 IIFE 启动脚本统一后缀为 `*.inline.ts`，非内联客户端模块禁止无绑定顶层副作用导入并统一显式导出幂等 `install*()`。
- 浏览器端状态同步与生命周期清理统一建立在三项基础原语之上：
  1. `src/lib/client/runtime/protocol.ts` 集中声明全部跨模块自定义事件、`history.state` 结构与文档/元素注册表，静态边界检查拦截模块外散写的 `new CustomEvent` 与 `Symbol.for`；
  2. `src/lib/client/runtime/scope.ts`（`createScope`）统一托管事件监听、定时器、动画帧、观察器与响应式副作用的销毁；
  3. `src/lib/client/runtime/signals.ts` 引入轻量 `@preact/signals-core`，在多状态联动模块（`components/appearance/controls.ts`、`components/notes/views.ts` 与互动 404 场景）中用派生计算与自动副作用替代分散的手动 DOM 同步；长生命周期异步协调器（`components/notes/stream.ts`）用可辨识联合类型显式表达互斥状态机。

## 否决的方案

- **继续仅在 404 保留 React 岛与 `lucide-react`**：90% 的 404 物理动画已在纯 TS 的 `scene-runtime.ts` 中实现，仅为少量局部状态与静态图标强制全站消费方安装 `react`、`react-dom` 与 `@astrojs/react`，导致 404 首屏多出约 45–55 KB gzip 运行时、且全站存在原生生命周期与 React 水合两套割裂机制。
- **手写零依赖 Signals**：实现极简版本容易遗漏批处理（`batch`）与钻石依赖防抖（glitch-free），而 `@preact/signals-core` 约 1.5 KB gzip、零传递依赖且不绑定任何虚拟 DOM 框架，性价比更高。
- **全站引入 React/Vue/Svelte 接管正文渲染**：博客内容以静态长文为主，整页水合会破坏静态首屏与低内存目标，且 `ResizeObserver` 换行测量、滚动锚定补偿与 `hidden="until-found"` 等底层操作仍需命令式 DOM 逃逸。

## 重审触发条件

- 当主题新增需要大规模动态子树 diff 或复杂多步表单编排（超过 10 个高度耦合交互视图）的核心产品功能，且 Signals + 轻量 DOM 模板的维护成本显著超过引入独立 UI 框架时；
- 当 `@preact/signals-core` 停止维护、出现不兼容破坏，或浏览器原生 Signals（TC39 Signals Proposal）达到 Baseline Widely available 时。
