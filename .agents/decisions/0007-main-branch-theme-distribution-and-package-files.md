---
status: accepted
scope: distribution
summary: 通过 GitHub main 分支直接分发主题包与 starter 模板，以 package.json files 白名单隔离仓库开发资产
---

# 0007: 通过 GitHub `main` 分支分发主题并以 `files` 白名单隔离开发资产

## 结论

主题包 `astro-theme-yinyang` 保持 `private: true`，消费站通过 `starter/` 模板与 `github:Cattle0Horse/astro-theme-yinyang#main` 直接从 GitHub `main` 分支安装，并在无版本变更时通过 `pnpm update astro-theme-yinyang` 更新锁文件。`package.json` 的 `exports` 固定导出 `.`、`./collections`、`./layout`，`files` 白名单仅包含 `src/` 下主题运行所需目录与入口文件，使 `.agents/`、`justfile`、`prek.toml`、`.rumdl.toml`、演示站内容与测试资产留在仓库开发面而不进入消费站依赖。

## 否决的方案

- **为每次主题迭代维护 npm registry 正式发版与语义化版本迁移表**：当前个人/开源主题迭代节奏紧凑，直接追踪 `main` 分支并由 `tests/distribution.ts` 自动化回归消费站安装、子路径构建与更新完整性更轻量。
- **单独维护一份剥离开发资产的导出仓库**：`package.json` `files` 与 `starter/` 模板已能天然隔离消费站安装产物，无需额外历史过滤同步链路。

## 重审触发条件

- 决定将 `astro-theme-yinyang` 正式发布至公共 npm registry 并对外承诺 SemVer 稳定版本线；
- 消费站引入不支持 `package.json` `files` 过滤的包安装方式，导致仓库开发文件污染用户构建产物。
