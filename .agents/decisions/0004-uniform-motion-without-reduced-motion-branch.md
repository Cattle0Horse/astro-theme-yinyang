---
status: accepted
scope: motion
summary: 全站统一采用临界阻尼微柔动效，CSS、脚本与 Astro 过渡样式均不按 prefers-reduced-motion 分支切换
---

# 0004: 全站统一临界阻尼动效且不做 `prefers-reduced-motion` 分支

## 结论

主题在所有系统设置下呈现一致的「静柔·微感」动效（临界阻尼、零过冲、可随时打断）。CSS、客户端脚本、Morphicons（`reducedMotion: "never"`）与构建产物均不按 `prefers-reduced-motion` 切换动画、过渡或滚动行为；`src/integration.ts` 的 Vite 插件主动剥离 Astro `viewtransitions.css` 内置的 `@media (prefers-reduced-motion)` 重置块，确保动效口径全站一致。

## 否决的方案

- **保留两套动效路径（完整动效 + `prefers-reduced-motion` 降级分支）**：双轨动效显著增加 View Transition、月签拖拽、目录滚动与 Morphicons 状态机测试矩阵和回归风险，且部分系统/虚拟环境默认开启减少动效导致作者预期的微柔反馈失效。

## 重审触发条件

- 项目明确承接要求符合 WCAG 2.1 AAA / 政府或企业无障碍合规审计（明确要求响应 `prefers-reduced-motion: reduce`）的外部发布目标；
- 主题新增公开配置项允许站长显式开启系统动效偏好适配。
