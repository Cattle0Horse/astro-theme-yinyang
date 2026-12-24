---
status: accepted
scope: content
summary: 在集合 loader 同步阶段直接拦截 draft 条目，阻止草稿及其独有本地图片进入 Astro 资源打包与公开输出
---

# 0003: 在集合同步阶段拦截草稿以阻断资源泄露

## 结论

`src/collections.ts` 通过自定义 `publishedGlob` loader 包装 Astro 原生 `glob()`，在集合同步写入 `store` 阶段即过滤并删除 `draft: true` 条目。草稿正文与仅被草稿引用的本地 Markdown 图片在渲染与资源收集之前就被排除，不会出现在公开路由、标签、RSS、Sitemap、LLMs、OG 卡片、`404-articles.json` 或 `/_astro/` 优化图片产物中。

## 否决的方案

- **仅在 `getCollection` 查询或各路由 `getStaticPaths` 中过滤 `draft`**：Astro 内容同步与图片引用分析在路由过滤之前就会处理草稿条目，导致草稿独有本地图片仍被打包进 `dist/_astro/` 造成未发布素材泄露，且新增路由易漏写过滤条件。

## 重审触发条件

- 主题需要支持在 `astro dev` 本地开发模式下实时预览 `draft: true` 条目（例如通过显式开发期开关区分 `dev` 与 `build`），且能保证生产构建仍完整拦截草稿及其独有附件。
