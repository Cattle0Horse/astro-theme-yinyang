# 架构决策档案

本目录存放跨模块架构权衡、否决方案与重审触发条件。现行规范以 [../spec/](../spec/) 为准；仅在做架构变更、重构或质疑既有约束时查阅本目录。

- `proposed`、`superseded`、`rejected` 均不构成当前约束；
- 未命中某条 `accepted` 决策的“重审触发条件”前遵守既有结论；命中后先提出讨论再改动；
- 新增或变更决策遵循 [decision-writing](../skills/decision-writing/SKILL.md)。

<!-- BEGIN:INDEX -->

索引由 `just decisions-sync` 自动生成，勿手动编辑。

## 现行决策（accepted）

- [architecture](0001-static-output-build-time-first.md): 固定纯静态输出并坚持构建期静态化优先，客户端代码按需加载且关闭脚本时保留完整基础阅读
- [architecture](0010-zero-react-client-signals-and-typed-protocol.md): 全仓移除 React 运行时与 peer 依赖，浏览器端采用统一生命周期作用域、强类型协议与 Signals 细粒度响应式状态管理
- [architecture](0011-astro-native-core-and-vertical-features.md): src/ 保留 Astro 顶层 routes/layouts/styles，并将业务与底座重组为 core/ 与垂直隔离的 features/，以路径加后缀静态强制运行域与零跨特性耦合
- [content](0003-draft-filtering-at-collection-sync.md): 在集合 loader 同步阶段直接拦截 draft 条目，阻止草稿及其独有本地图片进入 Astro 资源打包与公开输出
- [distribution](0007-main-branch-theme-distribution-and-package-files.md): 通过 GitHub main 分支直接分发主题包与 starter 模板，以 package.json files 白名单隔离仓库开发资产
- [motion](0004-uniform-motion-without-reduced-motion-branch.md): 全站统一采用临界阻尼微柔动效，CSS、脚本与 Astro 过渡样式均不按 prefers-reduced-motion 分支切换
- [notes](0005-static-month-pages-as-notes-timeline-source.md): Notes 时间线复用静态月份 HTML 页面作为动态续载数据源，配滑动窗口与会话 LRU 缓存，不维护独立 JSON 接口
- [performance](0006-build-time-font-subsetting-and-swap.md): 生产构建期按实际用字裁剪界面、阅读与代码字体并统一采用 font-display swap，辅以短预算等待与 ResizeObserver 补偿
- [reading](0008-inline-reading-bootstraps-and-progressive-upgrade.md): 外观首绘与旁注侧栏回退、代码折叠、图片重试采用构建期按需内联 IIFE 启动，完整交互异步升级并无缝接管
- [reading](0009-sidenote-unified-footnote-and-mobile-popover.md): 正文与旁注共享条目末尾脚注列表，窄屏改用顶层非模态锚定避让浮卡（popover manual）而不锁定滚动

## 历史档案（superseded / rejected）

- [architecture](0002-path-encoded-src-layering.md) `superseded -> 0011-astro-native-core-and-vertical-features.md`: src/ 按路径编码为 routes、layouts、components、lib/{server,client}、lib/markdown 单向无环 DAG，物理隔离构建期与浏览器端依赖

<!-- END:INDEX -->
