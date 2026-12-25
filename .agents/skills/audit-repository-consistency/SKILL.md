---
name: audit-repository-consistency
description: 对本仓库或指定提交范围执行只读一致性审计，核查契约与实现漂移、配置项/路由/样式变量不一致、分层与构建/浏览器边界违规、语义重复与可删冗余代码；默认只出证据化报告，仅在明确要求时修复。
---

# 仓库一致性审计

核查领域契约、共有工程规范、用户文档、主题配置与导出、`starter/` 模板、源码实现与自动化脚本是否保持一致，并识别可证实的边界漂移或冗余代码。默认**只读审计**，除非用户明确要求修复，不改写工作区文件。

## 1. 明确审计基线（Audit Basis）

开始前先确定并写明审计范围：

- **默认范围**：当前工作区（含已暂存、未暂存与未跟踪改动），记录 `HEAD` 完整提交 ID 及是否包含本地未提交变更；
- **指定版本或全仓**：明确指出是全仓审计，还是相对某基线提交（merge-base / 指定 commit）的增量审计；
- 仅在范围歧义会实质影响结论时提问；不要用抽样冒充全仓覆盖。

## 2. 本仓库四条审计通道

优先批量读取相关文件与检查结果，按以下四条主线交叉核对：

1. **领域契约、用户文档与实现一致性**
   - `src/site.config.ts` 的 `ThemeOptions` 与默认值、`src/integration.ts` 的条件路由注入、`package.json` 的 `exports`/`files` ↔ `starter/` 模板 ↔ [README.md](../../../README.md)；
   - `.agents/spec/` 5 篇领域契约（[architecture.md](../../spec/architecture.md)、[content-and-publishing.md](../../spec/content-and-publishing.md)、[design-system.md](../../spec/design-system.md)、[reading-and-navigation.md](../../spec/reading-and-navigation.md)、[notes-timeline.md](../../spec/notes-timeline.md)）↔ 真实 `src/`、`starter/` 与 `tests/`；
   - [.agents/development.md](../../development.md) 的工程规范与命令表 ↔ `package.json` scripts、`justfile`、`prek.toml`、`.github/workflows/links.yml`；
   - 发现不一致时先判定权威来源，不直接把实现漂移抄回规范来掩盖问题。
2. **共享概念与跨端边界一致**
   - 核查发布筛选与路径生成（`src/collections.ts`、`src/core/publishing/content.ts`、`content-format.ts`）、设计变量定义与使用（`src/styles/`、`src/core/ui/`、`src/features/`）、客户端换页与模块挂载（`src/layouts/entry-transition.ts`、`src/layouts/reading-loader.ts`、`src/features/notes/month-source.ts`）是否存在分叉口径；
   - 区分“必须收敛的重复策略”与“刻意隔离的边界代码”，不为表面相似强行抽象。
3. **无效与可删代码核验（先证伪再下结论）**
   - 标记任何文件、导出、CSS 变量、配置开关或依赖为“可删除”前，必须交叉检索：静态与动态导入、`?inline-reading` / `virtual:*` 虚拟模块、`package.json` `exports`/`files`、`starter/`、`tests/` 与 `.github/workflows/`；
   - 按 `确认可删` / `可合并冗余` / `受主题包导出或模板约束保留` / `未证实` 分类，不把“搜不到引用”直接等同于可删。
4. **机械护栏复核（仅运行非破坏性只读检查）**
   - 按需执行 `just boundaries-check`、`just decisions-check`、`just justfile-check`、`just configs-check`、`just md-check`、`just toml-check`、`just check`、`just agents-test`、`just test`（只读审计期间不执行会改写文件的 `just format`、`just md-fix`、`just toml-fmt`、`just justfile-fmt` 或 `just decisions-sync`）。

## 3. 输出证据化报告

- 开头写明：目标快照 / `HEAD` 完整提交 ID、对比基线或全仓范围、是否包含工作区未提交改动；
- 按严重度（高 / 中 / 低）列出可行动发现，每条包含：
  - 稳定编号、类别（规范漂移 / 实现漂移 / 边界违规 / 语义重复 / 可删代码）与置信度；
  - 确切证据（文件路径与行号）；
  - 现状与要求之间的具体差异及实际后果；
  - 权威归属与最小可行修复方案（可删代码需附核验依据）；
- 末尾写明实际执行的检查命令、结果与未覆盖边界；将“未证实疑点”与“已证实缺陷”分开列出。若无有效发现，说明已核查的范围。
- 仅在用户明确要求修复时进入修改阶段；修改 `.agents/spec/` 遵循 [spec-writing](../spec-writing/SKILL.md)，修改 `.agents/decisions/` 遵循 [decision-writing](../decision-writing/SKILL.md)，修改面向用户文档与界面文案遵循 [writing-for-human](../writing-for-human/SKILL.md)。
