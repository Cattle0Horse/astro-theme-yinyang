# 我的 YinYang 博客

使用 Node 24 和 pnpm。`pnpm install` 安装依赖，`pnpm dev` 启动本地预览。

- 在 `astro.config.ts` 的 `yinyang()` 中设置标题、描述和作者。标签页图标由浏览器按 URL 请求。将文件放在 `public/favicon.svg`，再设置 `favicon: "favicon.svg"`。
- 默认导航为 Blog、Notes、Tags 和 RSS。用 `navigation` 设置链接与顺序。自定义导航 SVG 放在 `src/assets/icons/`，主题会在构建时内联到页头。详见 [导航配置](https://github.com/Cattle0Horse/astro-theme-yinyang#导航)。
- 在 `astro.config.ts` 中用 `notFound.available` 选择 404 场景，用 `colorScheme` 设置默认配色、可用配色及访客切换选项。完整名单见 [404 场景与配色](https://github.com/Cattle0Horse/astro-theme-yinyang#404-场景与配色)。
- Blog 文章放在 `src/content/posts/<slug>/index.md`，填写 `title` 和 `date`。可以编辑或删除模板里的 `hello`。
- Notes 放在 `src/content/notes/YYYY-MM/NNN.md`，填写 `date`。附件放在条目目录内，在 Markdown 中用相对路径引用。
- `pnpm build` 生成 `dist/`。部署时设置 `SITE_URL`，GitHub Pages 项目站点再设置 `SITE_BASE=/仓库名`。

运行 `pnpm update astro-theme-yinyang` 获取最新提交并更新锁文件，再运行 `pnpm build` 验证站点。
