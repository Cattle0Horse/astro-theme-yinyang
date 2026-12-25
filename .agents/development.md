# 开发规范与工作流

本文档定义本仓库共有的代码质量原则、命名与注释规范、测试覆盖与隔离策略、仓库内四级决策落点，以及本地开发、验证与分发验收流程。领域架构、视觉与行为契约归属 `.agents/spec/`，面向用户的主题说明归属 [README.md](../README.md)，跨模块架构权衡与重审条件归属 [.agents/decisions/](decisions/AGENTS.md)。

## 代码质量与设计原则

将以下原则应用于功能实现、缺陷修复、重构与代码审查：

- **构建期优先，客户端按需加载**：优先在构建期通过 Astro、remark/rehype 与静态端点完成确定性计算与 HTML 输出；先用静态 HTML、原生控件和 CSS 实现基础阅读能力，再按需 hydrate 或加载交互模块。
- **职责单一，边界清晰**：用明确的命名、常量、数据结构和生命周期清理降低误用风险；状态就近管理，事件处理器表达用户操作，effects 负责外部订阅并在卸载或换页时清理。
- **高频路径分离测量与写入**：滚动、拖拽与尺寸监听路径分离 DOM 读取与样式写入，缓存稳定的布局指标并在容器尺寸、字号、字体或内容变化时失效；同步类交互覆盖尾部短内容、字号/字体替换与容器缩放边界。
- **架构演进优先，禁止补丁式修改**：开发不以最小改动范围为目标，而以性能、可维护性与可理解性为目标；允许随时重构，删除被替代的实现、冗余包装与废弃配置开关，修改共用规则时同步更新定义文件与全部调用处。
- **在归属处修根因**：修复缺陷先复现边界条件，修复后检查同类路径并同步更新契约与回归测试；严禁通过删断言、放宽阈值或跳过检查来凑通过。

## 语言、命名与注释规范

机械格式与静态规则由 `.oxfmtrc.json`、`.oxlintrc.json`、`tsconfig.json`、`.rumdl.toml`、`tombi` 与 `.agents/scripts/check-boundaries.mjs` 强制检查，此处只记录工具无法表达的语义约定：

- **语言划分**：代码标识符、代码注释与内部诊断信息使用英文；仓库文档、Commit Message、界面可读标签（`aria-label`、tooltip、状态文本）与演示站文案使用中文。
- **格式基线**：2 空格缩进、LF、`printWidth: 188`、无分号、无尾逗号，保留 `package.json` 键顺序；声明前后与类方法之间保持空行。
- **模块与文件命名**：
  - Astro 页面、布局与静态视图组件使用 `PascalCase.astro`；
  - TypeScript 模块与样式表使用 `kebab-case.ts` / `kebab-case.css`；
  - 特性目录内的构建期模块固定以 `.server.ts` 结尾、纯 AST 插件以 `.markdown.ts` 结尾；经 `inlineReading()` 打包为构建期内联 IIFE 的启动脚本固定以 `.inline.ts` 结尾，非内联客户端模块禁止无绑定顶层副作用导入，须显式导出幂等的 `install*()`；
  - `src/` 下禁止创建 `util`、`utils`、`helper`、`helpers`、`common`、`shared`、`manager` 等空泛命名的目录或文件；
  - 私有护栏与变更路由脚本归 `.agents/scripts/*.mjs`，对应单测归 `.agents/scripts/*.test.mjs`。
- **注释写 Why，不写 What 或 History**：
  - 删除复述代码动作的 What 注释，以及记录旧 bug、提交编号或已删逻辑的 History 注释（属于 Git Commit）；
  - 三类微决策保留紧邻代码的 Why 注释：**浏览器与宿主怪癖**（如页内查找滚动折叠代码块、View Transition 快照叠层顺序、Astro 过渡样式去 `prefers-reduced-motion`）、**非显性不变量**（如滚动锚定补偿、旁注/脚注节点借用与归还顺序、集合 loader 同步阶段拦截草稿）、**非显然阈值与预算**（如 150 ms 换页等待上限、80 ms 月份字体预算、15 行代码折叠阈值、临界阻尼时长公式）；
  - 内部私有函数优先靠命名与类型自解释，不机械补齐 JSDoc。

## 测试覆盖策略与隔离实践

在能够暴露回归的最便宜测试层验证每个行为。静态类型、导入边界、格式与配置 schema 交由静态检查拦截；构建产物、HTML/RSS/SEO/附件与 Markdown 转换交由 Node 静态测试验证；真实排版、滚动、焦点、动效中断与浏览器历史恢复交由 Playwright 浏览器测试验证；消费者站点安装、子路径构建与主题更新交由隔离分发脚本验证。避免编写仅镜像静态文案、CSS 类名或私有实现细节的脆弱测试。

| 测试面 | 命令 | 保护的行为 | 保留的集成边界 |
| --- | --- | --- | --- |
| 静态与契约护栏 | `just check` / `just boundaries-check` / `just decisions-check` / `just justfile-check` / `just configs-check` / `just md-check` / `just toml-check` | 格式、Oxlint、`astro check` 类型、路径分层与构建/浏览器隔离、决策索引、任务入口弃用项、工具配置未知/过时项、Markdown 断链与 TOML 规范 | 全仓快速静态扫描；Node 护栏（`boundaries-check`、`decisions-check`）同步接入 `pnpm check` 与 GitHub Actions CI |
| 静态构建与输出单测 | `just test`（`pnpm build && node --test tests/*.test.ts`） | Markdown/旁注/公式/表格转换、资源解析、ID 限定、草稿及其独有附件拦截、RSS/Sitemap/Robots/LLMs/OG 卡片、原文件与内联脚本按需输出 | 完整生产构建 `dist/` + `node:test` 校验构建产物与纯转换函数 |
| 离线站内链接检查 | `just test-links` | `dist/**/*.html` 全部站内相对链接、锚点与静态资源可达性 | Lychee 离线扫描 `dist/`，配合 `lychee.toml` 排除刻意构造的坏图回归样本 |
| 真实浏览器交互回归 | `just test-browser`（`tests/browser/*.spec.ts`） | 换页过渡、历史恢复、外观持久化、目录/旁注/脚注/代码/图片阅读交互、Notes 时间线、分页与 404 场景 | Playwright Chromium 连接独立 `astro preview` 静态服务（`127.0.0.1:4382`） |
| 主题包分发与更新验收 | `just test-distribution`（`tests/distribution.ts`） | 从无标签 `main` 安装 `astro-theme-yinyang`、`starter/` 建站、根路径与子路径构建、自定义页面与图标、更新主题后用户文件完整性 | 独立临时 Git 仓与临时消费站点，真实运行 `pnpm install` / `pnpm update` / `pnpm build` |
| 私有护栏脚本回归 | `just agents-test`（`.agents/scripts/*.test.mjs`） | 边界检查、配置检查、任务文件检查、决策同步、变更验证路由与真实 `prek` 提交拦截 | 独立临时目录与临时 Git 仓运行，不进入发包产物 |

### 改动验收对照

| 改动面 | 必核查范围 |
| --- | --- |
| 内容、Markdown 或路由 | 核对 `dist/` 页面、锚点、相对资源、草稿及其独有附件、标签、两条 RSS 与原文输出 |
| 布局、样式或设计变量 | 在桌面与手机视口对照实际页面，检查明暗、配色、长标题、宽内容及字体加载后的布局，核对联动与保持原样的区域 |
| 交互、动效或导航 | 用浏览器验证键盘与触屏路径、焦点归位与状态；导航改动覆盖直达、换页、历史恢复与无脚本阅读 |
| 构建、配置或主题分发 | 校验根路径与子路径资源、404 与 `starter/` 同步，运行 `just test-distribution` |

## 仓库内四级决策落点

所有粒度的工程决策按读取时机归入唯一落点：

| 决策粒度 | 落点 | 读取时机 |
| --- | --- | --- |
| 代码行级微决策（浏览器怪癖、不变量、阈值） | 紧邻代码的 Why 注释 | 读/改对应代码时直接看到 |
| 单次改动局部取舍 | Git Commit Body | 排查历史或质疑某次改动时通过 `git log` / `git blame` 查阅 |
| 领域现行架构、设计与行为契约 | `.agents/spec/` | 改动对应领域前阅读 |
| 跨模块架构权衡、否决方案与重审触发条件 | `.agents/decisions/` | 做架构调整、重构或质疑既有约束时按需查阅 |

`.agents/spec/` 与 `.agents/decisions/` 彼此独立，现行规范文档不引用决策文件。未命中某条 `accepted` 决策的重审触发条件前遵守既有结论；命中后先提出讨论再决定是否推翻。

## 本地开发与验证命令

根目录 [justfile](../justfile) 是跨平台（Windows PowerShell / POSIX shell）统一任务入口，底层复用 `pnpm` 与私有校验脚本：

| 命令 | 用途 |
| --- | --- |
| `just --list` | 列出全部可用任务 |
| `just verify --dry-run` / `just verify` | 按当前 Git 变更自动选择并执行验证（支持 `--json`、`--all`、`--push`、`--base <ref>`） |
| `just dev` / `just build` / `just preview` | 启动 Astro 开发服务器、生产静态构建或本地静态预览 |
| `just check` / `just format` | 运行全套检查（格式、lint、类型、架构边界、决策索引）或写入代码格式化 |
| `just boundaries-check` / `just decisions-check` / `just decisions-sync` | 静态检查 `src/` 路径分层与边界、校验或重新生成 `.agents/decisions/AGENTS.md` |
| `just justfile-check` / `just justfile-fmt` / `just configs-check` | 检查 `justfile` 语法/格式/弃用项、格式化 `justfile`、检查工具配置文件 |
| `just md-check` / `just md-fix` | 使用 `rumdl` 检查或自动修复 Markdown 规范与相对链接 |
| `just toml-check` / `just toml-fmt` | 使用 `tombi` 检查或格式化 TOML 文件与 schema |
| `just test` / `just test-links` | 构建站点并运行静态输出单测、Lychee 离线站内链接检查 |
| `just test-browser` / `just test-distribution` | 运行 Playwright 浏览器回归（可透传 spec 路径或参数）或分发验收 |
| `just agents-test` | 运行 `.agents/scripts/` 护栏脚本与 `prek` 拦截回归测试 |
| `just analyze-bundle` | 设置 `ANALYZE_BUNDLE=1` 执行构建并在 `.astro/reports/bundle.html` 生成客户端包体分布 |
| `just hooks-install` / `just hooks-run --all-files` | 安装 `pre-commit`（快速静态护栏）与 `pre-push`（按变更路由构建/链接/浏览器/分发验证）钩子或手动全量运行 |

- **运行环境与依赖**：要求 Node.js 24+ 与 `pnpm`（`pnpm install --frozen-lockfile`）；首次运行浏览器测试前需执行 `pnpm exec playwright install chromium`。
- **CI 边界**：`.github/workflows/links.yml` 在 Ubuntu Node 24 上执行 `pnpm check`（含 `boundaries-check` 与 `decisions-check`）、`pnpm test`、Lychee 链接检查、Playwright 浏览器测试与 `pnpm test:distribution`；`just`、`prek`、`rumdl`、`tombi` 仅用于本地开发与提交前护栏。
