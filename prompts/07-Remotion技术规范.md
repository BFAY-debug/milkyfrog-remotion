# Remotion 技术规范

修改这个 Remotion 项目时，请遵守以下技术约束：

【代码】
- 使用 React + Remotion；除 Remotion 官方包（`npx remotion add <包名>`，版本自动对齐）外，不要引入新的第三方依赖。
- 所有动画基于 `useCurrentFrame()` 和 `useVideoConfig()`，用 `interpolate()`、`Easing` 或 `spring()` 计算。
- 不要在渲染函数里使用 `Math.random()`；需要随机效果时用固定 seed 或预生成数组。
- 保持 Composition 的 `id`、`width`、`height`、`fps`、`durationInFrames` 与工作台当前设置一致。
- 不要修改 `src/index.ts` 的注册入口，除非明确要求新增 Composition。

【尺寸与安全区】
- 所有重要内容放在画面安全区内（四周至少留 7%）。
- 绝对定位元素要同时考虑横屏和竖屏画幅，不要写死只适配一种比例。

【验证】
- 修改后先调用 `remotion_render_frame` 渲染当前帧。
- 如果改了动画，至少检查开头、中段、结尾三个关键帧。
- 如果改了画幅或时长，重新读取 `/meta`，确认 Composition 参数已更新。

【回复】
用与用户相同的语言简短说明：改了哪些文件、改了什么、当前预览应该看什么。
