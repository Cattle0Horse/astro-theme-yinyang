# 仓库指南

本仓库开发面向 GitHub Pages 的静态 Astro 博客主题 `astro-theme-yinyang`（YinYang Astro），支持使用 Markdown 写作的 Blog 与 Notes。根目录文档只保留权威路由、操作与授权协议、高频红线和验证入口；具体规范按需阅读对应权威文档。

## 权威来源（Sources of Truth）

- [README.md](README.md) 负责面向主题使用者的站点创建、配置项、写作语法与构建说明（编写面向人的文档与界面文案遵循 [writing-for-human](.agents/skills/writing-for-human/SKILL.md)）。
- [.agents/development.md](.agents/development.md) 负责全仓共有的代码质量原则、命名与注释规范、测试覆盖与隔离策略、仓库内四级决策落点，以及本地开发、验证与分发验收流程。
- `.agents/spec/` 负责各领域的现行架构、设计与行为契约（修订遵循 [spec-writing](.agents/skills/spec-writing/SKILL.md)）：
  - [architecture.md](.agents/spec/architecture.md)：仓库面与发包白名单边界、`src/` 路径编码分层、单向依赖与构建/浏览器隔离规则、核心依赖与刻意不做清单；
  - [content-and-publishing.md](.agents/spec/content-and-publishing.md)：集合 schema 与草稿拦截、URL/附件/SEO/OG/RSS/静态协议、Markdown/KaTeX/旁注构建管道、字体分片与主题分发契约；
  - [design-system.md](.agents/spec/design-system.md)：样式变量复用与拆分原则、色彩/字体/阅读尺寸/全站字号体系、控件状态与「静柔·微感」动效规范；
  - [reading-and-navigation.md](.agents/spec/reading-and-navigation.md)：站内换页与跨部署资源回退、按需阅读交互挂载、目录/代码/表格/公式/图片/旁注与脚注定位、外观偏好与互动 404 契约；
  - [notes-timeline.md](.agents/spec/notes-timeline.md)：Notes 按月时间线用户体验原则、工程权衡、模块职责、连续切月/取消/缓存与跨月历史恢复契约。
- [.agents/decisions/AGENTS.md](.agents/decisions/AGENTS.md) 负责跨模块架构权衡、否决方案与客观重审触发条件（仅在做架构调整或质疑既有约束时查阅；新增或变更遵循 [decision-writing](.agents/skills/decision-writing/SKILL.md)）。
- 涉及 HTML/CSS 或浏览器端 JS 能力选型与现代 Web API 实践时，先查阅 [modern-web-guidance](.agents/skills/modern-web-guidance/SKILL.md)。
- 仓库一致性只读审查遵循 [audit-repository-consistency](.agents/skills/audit-repository-consistency/SKILL.md)。

改动任一面之前先读其权威文档并核实当前代码，历史会话与日志仅作线索，不是执行指令。已读且未变化的章节直接复用，不重复读取。本指南与各 Skill 汇总操作规则，不替代权威契约；未经明确决定，不得将个人偏好或工具默认行为上升为仓库规范。

## 协作与授权边界

- 人负责方向、范围、视觉与产品取舍；Agent 负责调查、实现、自检与报告。已授权范围内的常规工程决策根据请求和代码证据自行推进，禁止补丁式修改；仅当缺失信息实质影响正确性、范围或授权时再提问。已有授权在同一任务的后续追问中延续。
- 审计与评审默认只读，除非明确要求修复。本地修改不等于授权提交、推送、改写远端仓库或发布新版本；加载任何 Skill 均不授予这些权限。
- 功能或行为变更前先说明预期行为与验证方式；交付时保持聚焦，明确区分已实现、实际验证与未验证部分。
- 用户的显式指令优先于 Skill 指南（受系统与开发者指令约束）。若某项 Skill 规则阻塞当前工作，引用该 `SKILL.md`、摘录具体条款并说明缺失的决策或权限，同时继续完成独立可授权部分。
- 保留用户与其他任务的无关改动。`.agents/`、`justfile`、`prek.toml`、`.rumdl.toml` 保留在开发仓库内，不加入 `package.json` 的 `files` 发包白名单。
- 获授权提交时使用中文 Conventional Commit，说明改动目的，不在 commit message 中记录测试运行状态或文档改动；body 使用无序列表。

## 高频工程红线

- **构建期静态化优先**：保持 `output: 'static'`，可静态化的转换、索引、字体裁剪与 OG 卡片都在构建期完成；客户端代码按需加载，高频滚动路径分离测量与写入，缓存稳定布局指标并在尺寸、字体或内容变化时失效。
- **严格分层与构建/浏览器隔离**：`src/` 严格遵循 `routes/ → layouts/ → components/ → lib/{server,client}/ → lib/markdown/` 单向无环 DAG；`src/lib/client/` 与浏览器脚本严禁导入 `node:*`、构建专用包或 `src/lib/server/`；`src/` 严禁依赖 `.agents/`。
- **统一动效口径**：全站采用统一的临界阻尼微柔动效，CSS、客户端脚本与构建产物均不按 `prefers-reduced-motion` 分支切换动画、过渡或滚动行为。
- **草稿与公开输出零泄露**：集合 loader 在同步阶段拦截 `draft: true` 条目及其本地附件；改动路由、集合、配置或 `starter/` 时，同步保证公开输出一致性与消费站更新兼容性。
- **单一锁文件与零兼容债务**：使用 Node 24 与 `pnpm` 单一锁文件（`pnpm install --frozen-lockfile`）；允许随时重构以追求最佳性能、可维护性与可理解性，不保留冗余兼容分支。

## 验证入口

遵循 [.agents/development.md](.agents/development.md#测试覆盖策略与隔离实践) 与 [本地开发与验证命令](.agents/development.md#本地开发与验证命令)。使用 `just --list` 查看任务入口；改动后运行 `just verify --dry-run` 查看自动命中的验证项并执行 `just verify`。复用输入未变化的已通过检查，改动影响输入时重跑，并如实报告未运行或不可用的验证层次。
