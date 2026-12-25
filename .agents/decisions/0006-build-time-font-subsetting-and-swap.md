---
status: accepted
scope: performance
summary: 生产构建期按实际用字裁剪界面、阅读与代码字体并统一采用 font-display swap，辅以短预算等待与 ResizeObserver 补偿
---

# 0006: 构建期按用字裁剪字体与统一 `font-display: swap`

## 结论

生产构建在 `astro:build:done` 阶段扫描静态 HTML 实际用字与字重：OPPO Sans（400/500/600–700）按界面文字裁剪为 `fonts/ui.css`，Fira Code 按代码块用字裁剪为带 `unicode-range` 的 `fonts/code.css` 并仅在含代码的页面按需声明，霞鹜文楷 GB 按 Blog 与 Notes 分别裁剪常规（400）与标题/加粗（500–700）字重并复用内容哈希分片缓存，输出 `fonts/reading.css` 与 `fonts/notes.css`。全站字体统一声明 `font-display: swap`，配合本地指标校准后备 `@font-face`（`size-adjust`、`ascent-override`、`descent-override`）降低 FOUT 重排；Notes 时间线对影响排版的字体与交互保留最多 `80ms` 预算，超时后先以回退字体呈现，字体到达后由 `ResizeObserver` 同步刷新单段换行判断与滚动锚定偏移。

## 否决的方案

- **在浏览器端直接加载完整中文字体包或外部字体 CDN**：完整中文字体体积过大拖慢首屏，外部 CDN 违背纯静态自托管与离线可用原则。
- **使用 `font-display: block` 或无限等待字体就绪后再展示内容**：弱网环境下造成长时间空白闪烁（FOIT）或阻塞 Notes 切月响应。

## 重审触发条件

- 浏览器普遍原生支持 W3C Incremental Font Transfer（IFT）且 Astro/Vite 静态构建链原生集成，使构建期静态分片裁剪不再带来明显传输收益；
- 站点内容规模导致 `build-fonts.ts` 在无缓存冷构建下耗时超过 60 秒且并行裁剪优化已达上限。
