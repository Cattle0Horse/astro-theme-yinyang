---
name: writing-for-human
description: 编写、改写或润色面向主题使用者或读者的内容时使用，包括 README.md、starter/README.md、界面按钮/提示/无障碍文案及发布说明；确保以代码为依据、由浅入深、地道中文与直接反防御式行文。
---

# 面向人的文档与文案写作

本 Skill 适用于仓库中所有直接面向主题使用者或博客读者的内容（[README.md](../../../README.md)、[starter/README.md](../../../starter/README.md)、界面按钮可读名称/tooltip/状态播报与发布说明）。面向 Agent 与内部架构的规范归 `.agents/spec/`（遵循 [spec-writing](../spec-writing/SKILL.md)），不与本 Skill 混用。

## 1. 以真实代码与现行契约为依据

动笔前先核实 [src/site.config.ts](../../../src/site.config.ts)（`ThemeOptions` 与默认值）、[src/collections.ts](../../../src/collections.ts)（frontmatter 字段）、[src/integration.ts](../../../src/integration.ts)（条件注入路由）及对应 `.agents/spec/*.md`：

- 核对配置键路径、默认值、可选枚举（如 404 场景名、配色名、`schemaType`、内置图标名）与示例语法，不臆造未实现的配置项或行为；
- 涉及真实限制（如某 404 场景仅宽屏显示、`postsPerPage` 仅作用于 Notes 标签页、关闭某路由后需在消费站自定义）时如实说明。

## 2. 面向用户组织结构，而非复刻内部实现

用户文档帮助使用者快速建站、配置与写作，不是源码或内部契约的镜像：

1. **由浅入深，先结果后细节**：
   - 先给最小可运行的命令、配置示例或 Markdown 写法，再补充可选开关与边界行为；
   - 配置项说明按“做什么 → 怎么填/默认值 → 关闭或自定义的影响”组织。
2. **删掉不影响用户操作的内部机制**：
   - 不把内部模块名（如 `ReadingEntries`、`remarkSidenotes`、`month-source`）、内部缓存键或测试夹具写进用户文档；
   - 仅当构建行为直接影响用户决策时点出事实（如 `favicon` 未自定义时默认生成 `/favicon.ico`、`SITE_BASE` 控制子目录部署路径）。
3. **按载体匹配受众与篇幅**：

| 载体 | 读者 | 写作重心 |
| --- | --- | --- |
| [README.md](../../../README.md) | 安装与配置主题的站长 | 一条命令建站、核心配置示例、写作语法（含旁注）与构建部署说明 |
| [starter/README.md](../../../starter/README.md) | 刚创建模板站的新用户 | 最短启动路径、写第一篇文章/短记与升级主题的命令 |
| 界面 `aria-label` / tooltip / 状态文本 | 正在阅读博客的访客与读屏用户 | 动词开头、简短明确、状态切换后语义同步（如“显示行号”↔“隐藏行号”） |
| 更新说明 / Release Notes | 评估升级主题的站长 | 写用户可见的新能力、配置变化或问题修复，不写内部重构流水账或测试状态 |

## 3. 精确、地道、反防御式的中文表达

- **优先正面陈述，克制习惯性对比**：能直接说清用法时，少用“不是……而是……”“而非”“并非”；仅在易混淆边界（如“`postsPerPage` 仅影响 Notes 标签页”）保留对比。
- **删掉防御式废话**：不和假想读者辩论，不堆砌夸张修饰语。
- **单一术语、短句直述**：全文固定同一术语（Blog、Notes、旁注、速览、配色、字号、原文 Markdown）；中英文与数字间保持自然空格与全角标点。

## 4. 同步与验证

- 核对 [README.md](../../../README.md) 与 [starter/README.md](../../../starter/README.md) 中的配置键、命令和示例与源码一致；
- 核对代码块语言标注、相对链接与锚点有效；
- 运行 `just md-check` 与 `just verify`，确认 Markdown 规范与断链检查通过。
