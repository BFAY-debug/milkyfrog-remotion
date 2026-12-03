---
name: remotion-best-practices
description: Remotion 写法规则（Remotion 官方最佳实践的精简收录）。写或修改 Remotion 组合代码之前加载：动画与时序、多场景结构、转场、字体、音频/视频、字幕、特效、文本测量。只回答「代码怎么写」；建项目、预览、出帧、出片一律走 dsh-remotion-workbench 的工作台流程。
---

# Remotion 写法规则（精简自官方 remotion-best-practices，对应 Remotion 4.0.548）

本目录是 [remotion-dev/skills](https://github.com/remotion-dev/skills) 中「写法」部分的原文收录（commit `10b5cd0`，对应 Remotion 4.0.548），来源与许可见 [NOTICE.md](NOTICE.md)。建项目、开 Studio、命令行渲染、升级等「流程」类子包没有收录——这些由 MilkyFrog 工作台接管。

## 先读：与工作台的衔接和覆盖条款

- 写代码的规则以本目录为准；**流程**以 [dsh-remotion-workbench](../dsh-remotion-workbench.md) 为准。两者冲突时：预览 = 工作台实时预览（不要 `npx remotion studio`），出帧/出片 = `remotion_render_frame` / `remotion_render_video`（不要 `npx remotion render` / `still`），建项目 = 工作台「新建项目」模板（不要 `create-video`）。
- 规则里凡是「Studio 可编辑」「`Interactive.*`」「schema」「在 Studio 中打开」的要求，都是可选的：工作台预览不是 Studio，`Interactive.Div` 会按普通 div 渲染，不加也不影响出片。推荐保留的做法只有两条——`from` / `durationInFrames` 等时序属性直接写在 JSX 节点上、`interpolate()` 内联在 `style` 里——因为工作台靠它们解析场景大纲。
- 资源文件放项目的 `public/`，用 `staticFile()` 引用（工作台的「素材」页也是存到那里）。
- 工作台模板已装好：`remotion`、`@remotion/cli`、`@remotion/media`、`@remotion/transitions`、`@remotion/google-fonts`、`@remotion/layout-utils`（全部 4.0.548）。需要其它包时在项目目录执行 `npx remotion add <包名>`，它会装上与 `remotion` 同版本的那一版；不要手写版本号。

## 路由表

`MUST` 是硬性要求，`SHOULD` 是建议，`MAY` 是可选，`CAN` 是能力说明。按任务加载对应文件，不必全文通读。

### 通用与结构（新写组合时按此顺序读）

| 主题 | 文件 |
|---|---|
| 总则：`useCurrentFrame()` 放在最小组件、`fps` 取自 `useVideoConfig()`、只用 `interpolate()`/`Easing` 驱动动画（CSS transition/animation 不会正确渲染） | [remotion-markup/REFERENCE.md](remotion-markup/REFERENCE.md) |
| 先定「编辑单元」再定层级：场景 / 轨道 / 共享时序边界 | [remotion-interactivity/timeline-structure.md](remotion-interactivity/timeline-structure.md) |
| 多场景视频：命名 `Track` + 每场显式 `from`/`durationInFrames`，或 `TransitionSeries.Sequence` | [remotion-markup/multi-scene-video.md](remotion-markup/multi-scene-video.md) |
| 时序与延时、裁剪：`<Sequence>`、`from`、`trimBefore`、`durationInFrames` 的运算顺序 | [remotion-markup/timing.md](remotion-markup/timing.md)、[timing-props.md](remotion-markup/timing-props.md)、[sequencing.md](remotion-markup/sequencing.md) |
| 组合与静帧、`<Composition>` 的写法 | [remotion-markup/compositions.md](remotion-markup/compositions.md) |
| 动态时长/尺寸/数据（`calculateMetadata`） | [remotion-markup/calculate-metadata.md](remotion-markup/calculate-metadata.md) |
| 参数化视频（`defaultProps` / `inputProps`） | [remotion-markup/parameters.md](remotion-markup/parameters.md) |
| 多个组合共享代码 | [remotion-markup/connected-compositions.md](remotion-markup/connected-compositions.md) |

### 动画与视觉效果

| 主题 | 文件 |
|---|---|
| 场景转场（`TransitionSeries` + fade/slide/wipe…） | [remotion-markup/transitions.md](remotion-markup/transitions.md) |
| 文字高亮、圈注、下划线、删除线、框选 | [remotion-markup/text-highlights.md](remotion-markup/text-highlights.md) |
| 内联关键帧与特效 | [remotion-interactivity/inline-effects.md](remotion-interactivity/inline-effects.md) |
| 视觉/像素特效（`effects` 属性） | [remotion-markup/effects.md](remotion-markup/effects.md) |
| 色彩校正、光斑 | [remotion-markup/color-correction.md](remotion-markup/color-correction.md)、[light-leaks.md](remotion-markup/light-leaks.md) |
| 运动模糊 | [remotion-markup/motion-blur.md](remotion-markup/motion-blur.md) |
| 3D 内容（Three.js 等） | [remotion-markup/3d.md](remotion-markup/3d.md) |
| Lottie 动画 | [remotion-markup/lottie.md](remotion-markup/lottie.md) |
| 阿拉伯文与从右到左文本 | [remotion-markup/arabic-text.md](remotion-markup/arabic-text.md) |

### 文字与字体

| 主题 | 文件 |
|---|---|
| Google 字体 | [remotion-markup/google-fonts.md](remotion-markup/google-fonts.md) |
| 本地字体 | [remotion-markup/local-fonts.md](remotion-markup/local-fonts.md) |
| 测量 DOM 节点尺寸 / 文本宽度 | [remotion-markup/measuring-dom-nodes.md](remotion-markup/measuring-dom-nodes.md)、[measuring-text.md](remotion-markup/measuring-text.md) |

### 媒体：图片、视频、音频、字幕

| 主题 | 文件 |
|---|---|
| `@remotion/media` 的 `<Video>` / `<Audio>`、`<CanvasImage>`、`<AnimatedImage>` | [remotion-markup/REFERENCE.md](remotion-markup/REFERENCE.md) 「Media components」 |
| 图片 / GIF / 高级图片 | [remotion-markup/images.md](remotion-markup/images.md)、[gifs.md](remotion-markup/gifs.md) |
| 嵌入视频 / 嵌入音频 / 裁剪 / 视频抠像 | [remotion-markup/embedding-videos.md](remotion-markup/embedding-videos.md)、[audio.md](remotion-markup/audio.md)、[cropping.md](remotion-markup/cropping.md)、[video-matting.md](remotion-markup/video-matting.md) |
| 音效、音频可视化、静音检测 | [remotion-markup/sfx.md](remotion-markup/sfx.md)、[audio-visualization.md](remotion-markup/audio-visualization.md)、[silence-detection.md](remotion-markup/silence-detection.md) |
| 字幕：显示/动画、导入 SRT、语音转写 | [remotion-captions/REFERENCE.md](remotion-captions/REFERENCE.md) → [display-captions.md](remotion-captions/display-captions.md)、[import-srt-captions.md](remotion-captions/import-srt-captions.md)、[transcribe-captions.md](remotion-captions/transcribe-captions.md) |
| 用 Mediabunny 取时长/尺寸/可解码性 | [remotion-multimedia/REFERENCE.md](remotion-multimedia/REFERENCE.md) → [get-audio-duration.md](remotion-multimedia/get-audio-duration.md)、[get-video-duration.md](remotion-multimedia/get-video-duration.md)、[get-video-dimensions.md](remotion-multimedia/get-video-dimensions.md) |
| 直接调用 FFmpeg、视频剪辑式裁切 | [remotion-markup/ffmpeg.md](remotion-markup/ffmpeg.md)、[video-editing.md](remotion-markup/video-editing.md) |
| Canvas 里画 HTML | [remotion-markup/html-in-canvas.md](remotion-markup/html-in-canvas.md) |

### 没有收录的

- 地图动画（Mapbox / MapLibre / MapTiler / CesiumJS）：见官方文档 https://www.remotion.dev/docs/maps 。
- Remotion Elements、OpenTimelineIO 导出、SaaS 部署、许可说明：见 https://www.remotion.dev/docs 。

## 改动后怎么看效果

保存文件后工作台实时预览会在 2–3 秒内重编译；需要精确到某一帧的像素/颜色检查时用 `remotion_render_frame` 出一张静帧。保留用户在对话之外做的修改——发现意外改动时先确认，不要覆盖。
