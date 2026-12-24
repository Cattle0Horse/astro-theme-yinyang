---
name: decision-writing
description: 新增、细化或推翻仓库架构决策记录（.agents/decisions/）时使用；确保先检索旧决策、判定关系并同步更新自动索引。
---

# 编写与变更架构决策

## 何时使用

- 做出跨模块架构权衡、技术选型或需要长期防止被误重构推翻的约束时；
- 准备新增某项“刻意不做清单”条目，或当前任务已命中某条旧决策的“重审触发条件”时。

代码行级微决策直接写紧邻代码的 Why 注释，单次改动局部取舍写进 Git Commit Body，不需要新建决策文件。

## 执行步骤

1. **前置检索（防遗漏旧决策）**
   - 阅读 [.agents/decisions/AGENTS.md](../../decisions/AGENTS.md)，筛选与当前主题相关 `scope` 的全部 `accepted` 记录。

2. **明确新旧决策关系**
   - **独立新增**：与现有 `accepted` 决策无冲突，取下一个 4 位递增编号新建 `<NNNN>-<kebab-case>.md`；
   - **细化补充**：保留旧决策为 `accepted`，在新决策正文中注明关联；
   - **推翻替代**：必须同步更新新旧决策文件的 frontmatter，禁止新旧两条 `accepted` 决策并存。

3. **编写决策正文（短小、高密度、可判定）**
   - 顶部 YAML frontmatter 必填字段：
     - `status`：`proposed | accepted | superseded | rejected`
     - `scope`：简短英文领域标签（如 `architecture`、`content`、`motion`、`notes`、`performance`、`distribution`、`reading`）
     - `summary`：一句中文摘要（将直接渲染进 `.agents/decisions/AGENTS.md`）
     - 推翻旧决策时在新文件写 `supersedes: <旧文件名>`（支持单个文件名或 YAML 列表），旧文件改为 `status: superseded` 并写 `superseded_by: <新文件名>`。
   - 正文固定三节：`## 结论`、`## 否决的方案`、`## 重审触发条件`。
   - **重审触发条件必须是可客观判定的事实变化**（规模阈值、浏览器/Astro 能力变化、部署模式变化、可量化维护摩擦），禁止写“性能不够时”“变得复杂时”等模糊描述。

4. **同一次改动完成索引同步**
   - 运行 `just decisions-sync` 校验元数据与双向引用，并重新生成 `.agents/decisions/AGENTS.md`；
   - 若同时调整了领域架构/行为契约或全仓工程规范，独立更新对应的 `.agents/spec/*.md` 或 [.agents/development.md](../../development.md)（不在 spec 中引用决策文件），再运行 `just verify` 确认检查通过。
