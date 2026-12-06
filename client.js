/**
 * Browser half of the milkyfrog-remotion bundle.
 *
 * Registers the "MilkyFrog" tab into the same `conversation.view` ring as
 * 对话 / 轨迹 / 上下文. The panel is a full-height studio: live preview,
 * canvas/timeline controls, agent tuning and step review.
 *
 * v0.3: full-bleed layout, refined pixel-studio look,
 * Chinese-only controls, project metadata aware sizing, render timer and
 * download actions.
 *
 * The full-bleed layout keeps the host's `data-conversation-composer-overlay`
 * view contract (width handles hidden, view area sized by the host) and adds one
 * scoped rule that hides the composer seat while the panel is mounted. The
 * MilkyFrog tab label gets the mascot through a debounced observer; keyboard
 * shortcuts only act while focus is inside the panel.
 *
 * All panel strings are authored in Chinese and translated on the client:
 * `t()` looks up the English text of the panel's own strings, `tHost()` maps
 * the host's Chinese messages (errors, logs, warnings) by exact match or
 * pattern, so the host API and the agent-facing tool output stay unchanged.
 * The language follows the DSH locale service (`inject: ['slots', 'locale']`)
 * and falls back to the browser language before the runtime is attached.
 */
window.__ModuleLoader__.load({
  id: 'milkyfrog-remotion',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useLayoutEffect, useMemo, useRef } = React;

    const API = '/api/milkyfrog-remotion';
    const MAX_QUEUE = 30; // persisted render-queue jobs per conversation

    // -------------------------------------------------------------------------
    // i18n — the panel is authored in Chinese. `t()` returns the English text
    // when the DSH language is English (falling back to the browser language
    // before the runtime is attached), otherwise the original. Strings that
    // originate in the host process (errors, logs, warnings) keep their Chinese
    // source and are translated on the client by `tHost()`, so the host API and
    // the agent-facing tool messages stay unchanged.
    // -------------------------------------------------------------------------
    let localeRuntime = null;
    const getLocaleRuntime = () => localeRuntime;
    const currentLanguage = () => {
      const runtime = localeRuntime;
      const active = runtime && typeof runtime.getLocale === 'function' ? String(runtime.getLocale().active || '') : '';
      if (active === 'zh' || active === 'en') return active;
      return /^zh\b/i.test(typeof navigator === 'undefined' ? '' : String(navigator.language || '')) ? 'zh' : 'en';
    };
    const fillParams = (text, params) => (
      params === undefined || params === null
        ? text
        : text.replace(/\{([a-zA-Z]+)\}/g, (match, key) => (params[key] === undefined ? match : String(params[key])))
    );
    const EN = {
      '空项目': 'Empty project',
      '草稿': 'Draft',
      '预览就绪': 'Preview ready',
      '修改中': 'Iterating',
      '已批准导出': 'Export approved',
      '导出中': 'Exporting',
      '已完成': 'Done',
      '横屏宽屏': 'Landscape 16:9',
      '竖屏短视频': 'Portrait 9:16',
      '方形方图': 'Square 1:1',
      '竖版内容': 'Portrait 4:5',
      '画面与构图': 'Framing & composition',
      '动画与节奏': 'Motion & pacing',
      '文字与字幕': 'Text & captions',
      '配色与风格': 'Color & style',
      '声音与转场': 'Sound & transitions',
      '电影感构图': 'Cinematic framing',
      '主体更突出': 'Emphasize the subject',
      '多留白': 'More negative space',
      '加前景层次': 'Foreground depth',
      '背景更干净': 'Cleaner background',
      '镜头缓慢推近': 'Slow push-in',
      '加一个入场动画': 'Add an entrance',
      '节奏更快': 'Faster pacing',
      '依次出现': 'Staggered reveals',
      '呼吸感': 'Breathing motion',
      '结尾定格': 'Hold the ending',
      '更自然的缓动': 'Natural easing',
      '标题更醒目': 'Bolder title',
      '字幕居中': 'Centered captions',
      '字幕逐字出现': 'Word-by-word captions',
      '字体更粗': 'Heavier type',
      '副标题弱化': 'Quieter subtitle',
      '文字加底板': 'Text backing plate',
      '配色更活泼': 'Playful colors',
      '改成暖色调': 'Warm palette',
      '高级黑白': 'Monochrome',
      '霓虹赛博': 'Neon cyberpunk',
      '渐变更有层次': 'Richer gradients',
      '降低饱和度': 'Lower saturation',
      '加轻快背景乐': 'Upbeat music',
      '加点击音效': 'Click sounds',
      '淡入淡出': 'Fade transitions',
      '转场更快': 'Faster transitions',
      '音乐结尾淡出': 'Fade music out',
      '请把画面构图调整得更有电影感：主体放在三分线附近，前景、中景、背景有层次，留白得当，不要死板居中。': 'Make the framing more cinematic: place the subject near the rule-of-thirds lines, layer foreground, midground and background, keep generous negative space, and avoid a rigid centered composition.',
      '请把画面主体放大并突出，占据画面约 60%，背景适当虚化或简化，让第一眼就能看到主体。': 'Enlarge and emphasize the main subject so it fills about 60% of the frame; blur or simplify the background so the subject is the first thing you see.',
      '请增加画面留白，减少装饰元素，让标题和主体有呼吸空间，不要堆满画面。': 'Add more negative space and fewer decorative elements so the title and subject can breathe; do not fill the whole frame.',
      '请在画面前景加入轻微运动的光斑、粒子或几何形状，制造空间层次，但不要遮挡主体。': 'Add subtle moving light spots, particles or geometric shapes in the foreground for depth, without covering the subject.',
      '请简化背景：去掉多余装饰和杂乱元素，只保留与主题相关的两个层次，让主体更清楚。': 'Simplify the background: remove extra ornaments and clutter, keep only two layers related to the theme, and make the subject clearer.',
      '请给画面加一个非常缓慢的推近镜头，幅度控制在 8% 左右，让画面有电影感但不晃动。': 'Add a very slow push-in of roughly 8% for a cinematic feel, without any camera shake.',
      '请给标题加一个 0.8 秒的入场动画：从下方 40px 弹入，带轻微 overshoot，然后稳定，不要所有元素同时出现。': 'Add a 0.8s entrance to the title: spring in from 40px below with a slight overshoot and then settle; do not let every element appear at once.',
      '请把整体节奏加快：减少每个画面的停留时间，让元素更快进入和退出，但重要文字至少保留 1.2 秒。': 'Speed up the overall pacing: shorten how long each shot holds and bring elements in and out faster, but keep important text on screen for at least 1.2s.',
      '请让画面元素按“主标题 → 副标题 → 装饰元素”的顺序依次出现，每个间隔 0.15–0.25 秒。': 'Reveal the elements in order — main title, subtitle, decorations — spaced 0.15–0.25s apart.',
      '请给静止画面加入非常轻微的呼吸运动：整体缩放 1–2%，或上下漂浮 1–3px，不要明显晃动。': 'Give the static shot a very subtle breathing motion: scale 1–2% or float 1–3px vertically, without visible shaking.',
      '请在结尾让画面稳定停留 1 秒，所有元素停止运动，给观众一个明确的收束。': 'Let the final shot hold still for 1s with every element at rest, giving the video a clear ending.',
      '请把所有动画改成更自然的缓动：使用 Easing.out(Easing.cubic) 或 spring()，不要线性移动。': 'Switch all animations to natural easing — Easing.out(Easing.cubic) or spring() — instead of linear motion.',
      '请把主标题做得更醒目：加大字号、提高对比度、增加字重，并让副标题明显弱于主标题。': 'Make the main title more prominent: larger size, higher contrast, heavier weight, and make the subtitle clearly subordinate.',
      '请把字幕改到画面底部居中，距离底边至少 8% 高度；每行不超过 18 个中文字符。': 'Move the captions to the bottom center, at least 8% of the height above the bottom edge, with no more than 18 characters per line.',
      '请让字幕逐字出现，阅读速度控制在每秒 4–6 个汉字，出现时淡入 0.2 秒，消失时淡出 0.2 秒。': 'Reveal captions word by word at 4–6 characters per second, fading in over 0.2s and out over 0.2s.',
      '请把标题和重点文字的字重调得更粗，使用 700–900 字重，正文和副标题保持 400–500。': 'Make the title and key text heavier (700–900 weight) while body text and subtitles stay at 400–500.',
      '请降低副标题的视觉权重：字号约为主标题的 1/2，颜色降低一档亮度，不要抢主标题。': 'Reduce the subtitle\'s visual weight: about half the title size and one step lower in brightness, so it never competes with the title.',
      '请给复杂背景上的文字加一层半透明底板或柔和阴影，保证文字清晰可读，但不要遮挡画面主体。': 'Add a semi-transparent backing plate or soft shadow behind text on busy backgrounds so it stays readable without covering the subject.',
      '请把配色改得更活泼：使用粉、橙、青、紫的糖果渐变和彩色纸片，但控制饱和度，避免刺眼。': 'Make the palette more playful: candy gradients and confetti in pink, orange, cyan and purple, with controlled saturation so nothing is harsh.',
      '请把整体色调改成暖色：橙、粉、暖黄为主，降低蓝色和紫色面积，营造温暖柔和的氛围。': 'Shift to a warm palette — orange, pink and warm yellow dominant, less blue and purple — for a soft, cozy mood.',
      '请把画面改成黑白灰的高级风格：低饱和、强对比、细线条、大量留白，不要出现鲜艳颜色。': 'Turn the frame into a refined black-and-white look: low saturation, strong contrast, thin lines and lots of negative space, no vivid colors.',
      '请把画面改成霓虹赛博风：深色背景、青色和紫色霓虹光、网格和扫描线，发光不要过量。': 'Switch to a neon cyberpunk style: dark background, cyan and purple glow, grids and scanlines, without overdoing the glow.',
      '请让渐变更有层次：使用三段以上颜色过渡，并在画面中加入同色系的柔和光斑，避免单调平面。': 'Give gradients more depth: three or more color stops plus soft same-hue light blobs in the frame, avoiding a flat look.',
      '请降低整体饱和度，让颜色更柔和高级，同时保留主色和强调色的对比。': 'Lower the overall saturation for softer, more premium colors while keeping the contrast between primary and accent colors.',
      '请给视频加一段轻快的背景音乐，音量控制在人声的 30%–40%，开头 0.5 秒淡入，结尾 1 秒淡出。': 'Add upbeat background music at 30–40% of the voice volume, fading in over 0.5s at the start and out over 1s at the end.',
      '请在文字出现和画面切换处加轻微的点击/弹出音效，不要每个元素都加，保持克制。': 'Add light click/pop sounds where text appears and shots change; do not put one on every element — keep it restrained.',
      '请使用淡入淡出或轻微推拉转场，每个转场 0.3–0.5 秒，整支视频只使用一种主要转场方式。': 'Use fade or gentle push transitions of 0.3–0.5s each, with a single main transition style for the whole video.',
      '请把转场速度加快到 0.25–0.35 秒，让节奏更利落，但不要出现闪烁或突兀的跳切。': 'Speed transitions up to 0.25–0.35s for a crisper rhythm, without flicker or jarring jump cuts.',
      '请在结尾 1 秒让音乐自然淡出，最后一个画面停留 1 秒后再结束。': 'Fade the music out naturally over the last second and hold the final shot for 1s before ending.',
      '脉冲标题': 'Pulse Title',
      '竖版社交卡片': 'Vertical Social Card',
      '产品发布': 'Product Reveal',
      '请求失败（{status}）': 'Request failed ({status})',
      '请求超时，请稍后重试': 'Request timed out, please try again',
      '读取素材失败：{message}': 'Failed to load assets: {message}',
      '读取场景失败：{message}': 'Failed to load scenes: {message}',
      '项目已创建：{path}{warnings}': 'Project created: {path}{warnings}',
      '创建项目失败：{message}': 'Failed to create the project: {message}',
      '已上传 {count} 个素材': 'Uploaded {count} asset(s)',
      '上传素材失败：{message}': 'Failed to upload assets: {message}',
      '确定删除素材「{path}」吗？': 'Delete asset "{path}"?',
      '删除素材失败：{message}': 'Failed to delete the asset: {message}',
      '请填写项目名称': 'Enter a project name',
      '请选择项目父目录': 'Choose a parent folder for the project',
      '素材已删除': 'Asset deleted',
      '更新时间失败：{message}': 'Failed to update timing: {message}',
      '更新属性失败：{message}': 'Failed to update properties: {message}',
      '读取文件失败': 'Failed to read the file',
      '请先绑定项目目录': 'Bind a project folder first',
      '请先打开场景页并等待解析完成': 'Open the Scenes tab and wait for the outline to finish parsing',
      '时间参数不合法': 'Invalid timing values',
      '场景时间已更新': 'Scene timing updated',
      '属性必须是正整数': 'Values must be positive integers',
      'Composition 属性已更新，预览将自动重建': 'Composition properties updated; the preview rebuilds automatically',
      '读取工程信息失败': 'Failed to read project info',
      '会话未就绪：请从对话中的“MilkyFrog”标签打开': 'Session not ready: open the "MilkyFrog" tab in the conversation',
      '已请求重新编译实时预览': 'Live preview rebuild requested',
      '读取目录失败': 'Failed to read the folder',
      '开始导出成片': 'Exporting video',
      '开始渲染第 {frame} 帧': 'Rendering frame {frame}',
      '渲染请求失败：{message}': 'Render request failed: {message}',
      '导出成片': 'Export video',
      '第 {frame} 帧': 'Frame {frame}',
      '已加入渲染队列：{job}': 'Queued: {job}',
      '队列任务开始渲染：{job}': 'Queued job started: {job}',
      '渲染任务已加入队列，前一个任务完成后会自动开始': 'Queued; it starts automatically after the previous render finishes',
      '渲染忙，已自动加入队列': 'Renderer busy — added to the queue',
      '队列任务多次失败，已移除：{job}': 'Queued job failed repeatedly and was removed: {job}',
      '已取消排队任务': 'Queued job cancelled',
      '已在审查页确认导出': 'Export confirmed in the Review tab',
      '确认导出失败：{message}': 'Export confirmation failed: {message}',
      '确定要回滚这次变更吗？当前文件会被覆盖。': 'Revert this change? Current files will be overwritten.',
      '已回滚到所选变更之前': 'Reverted to the state before the selected change',
      '回滚失败：{message}': 'Revert failed: {message}',
      '已发送给智能体：{text}': 'Sent to agent: {text}',
      '发送失败：{message}': 'Failed to send: {message}',
      '已把《{title}》填入微调输入框': 'Inserted "{title}" into the fine-tuning box',
      '已复制《{title}》': 'Copied "{title}"',
      '复制失败：浏览器未授权剪贴板': 'Copy failed: clipboard access denied',
      '目前支持 .md / .txt 文本提示词': 'Only .md / .txt prompt files are supported',
      '文件过大：最大 512 KB': 'File too large: 512 KB max',
      '文件内容为空': 'The file is empty',
      '已保存到我的提示词库：《{title}》': 'Saved to my prompts: "{title}"',
      '已临时载入本地文件《{title}》，刷新页面后失效': 'Loaded "{title}" for this page only; it disappears on refresh',
      '导入提示词失败：{message}': 'Failed to import the prompt: {message}',
      '内置预设不可删除': 'Built-in presets cannot be deleted',
      '确定删除《{title}》吗？': 'Delete "{title}"?',
      '已删除《{title}》': 'Deleted "{title}"',
      '删除提示词失败：{message}': 'Failed to delete the prompt: {message}',
      '画幅宽高需为 16~7680 之间的整数': 'Width and height must be integers between 16 and 7680',
      '请先填写项目目录': 'Enter the project folder first',
      '自定义比例': 'Custom ratio',
      '自定义分辨率': 'Custom resolution',
      '请把视频画幅改成 {size}（{shape}，{quality}），并保证现有内容在这个画幅下构图合理。改完调用 remotion_render_frame 让我在面板里看到效果。': 'Change the video canvas to {size} ({shape}, {quality}) and keep the existing content well composed at that size. Then call remotion_render_frame so I can see the result in the panel.',
      '画幅请求已发送：{size}': 'Canvas request sent: {size}',
      '未连接会话': 'No session',
      '未绑定项目': 'No project',
      '正在导出成片 {clock}': 'Exporting video {clock}',
      '正在渲染单帧 {clock}': 'Rendering still {clock}',
      '项目被另一个对话占用': 'Project in use by another conversation',
      '编译预览 {progress}%': 'Building preview {progress}%',
      '预览编译失败': 'Preview build failed',
      '已连接 · {count} 个任务排队': 'Connected · {count} queued',
      '已连接 · 实时预览': 'Connected · live preview',
      '已连接 · 准备中': 'Connected · preparing',
      '智能体正在处理：{text}': 'Agent is working on: {text}',
      '修改视频': 'Edit video',
      '正在重建实时预览 {progress}%': 'Rebuilding live preview {progress}%',
      '还没有绑定项目': 'No project bound yet',
      '每个对话只使用自己的项目。填写右侧「画幅」页签中的项目目录；还没有项目时，可以直接让智能体创建一个 Remotion 工程。': 'Each conversation uses its own project. Fill in the project folder in the "Canvas" tab on the right, or ask the agent to create a Remotion project for you.',
      '选择项目目录': 'Choose project folder',
      '手动填写': 'Enter manually',
      '实时预览': 'Live preview',
      '预览运行异常': 'Preview error',
      '重新编译': 'Rebuild',
      '小奶蛙': 'MilkyFrog',
      '切换合成': 'Switch composition',
      '渲染当前帧': 'Render current frame',
      '浏览器内实时渲染：修改代码或发送微调后会自动重新编译，无需先导出视频': 'Rendered live in the browser: rebuilds automatically after code changes or fine-tuning — no export needed',
      '● 实时预览': '● Live preview',
      '○ 预览准备中': '○ Preview starting',
      '{width} × {height} · {fps} 帧/秒': '{width} × {height} · {fps} fps',
      '正在导出成片': 'Exporting video',
      '正在渲染单帧': 'Rendering a still',
      '已用时 {clock}': 'Elapsed {clock}',
      '正在编译实时预览': 'Building live preview',
      '{progress}% · 修改代码后会自动重新编译': '{progress}% · rebuilds automatically after code changes',
      '实时预览编译失败': 'Live preview build failed',
      '请查看右侧步骤记录': 'See the step log on the right',
      '暂停': 'Pause',
      '播放': 'Play',
      '上一帧': 'Previous frame',
      '下一帧': 'Next frame',
      '第 {frame} 帧 / 共 {total} 帧': 'Frame {frame} / {total}',
      '渲染此帧': 'Render this frame',
      '快捷键：空格 播放/暂停 · ←/→ 逐帧 · J / K / L 快退 / 播放 / 快进': 'Shortcuts: Space play/pause · ←/→ step · J / K / L rewind / play / forward',
      '比例': 'Aspect',
      '清晰度': 'Resolution',
      '项目': 'Project',
      '智能体': 'Agent',
      '画幅': 'Canvas',
      '素材': 'Assets',
      '场景': 'Scenes',
      '提示词': 'Prompts',
      '审查': 'Review',
      '选择一个已有项目，或从模板中心创建一个新的 Remotion 工程。': 'Pick an existing project or create a new Remotion project from the template gallery.',
      '＋ 新建项目': '+ New project',
      '当前还没有绑定项目。': 'No project bound yet.',
      '最近项目': 'Recent projects',
      '模板中心': 'Template gallery',
      '正在读取项目模板…': 'Loading templates…',
      '项目状态': 'Project status',
      '工程：': 'Project: ',
      '合成：': 'Composition: ',
      '预览：': 'Preview: ',
      '变更：': 'Changes: ',
      '未绑定': 'not bound',
      '未开始': 'not started',
      '素材库': 'Assets',
      '素材保存在项目的 public/ 目录，可在 Remotion 中用 staticFile("文件名") 引用。': 'Assets live in the project\'s public/ folder; reference them with staticFile("name") in Remotion.',
      '正在上传…': 'Uploading…',
      '上传素材': 'Upload assets',
      '刷新列表': 'Refresh',
      '正在读取素材…': 'Loading assets…',
      '还没有素材。上传图片、视频或音频后会显示在这里。': 'No assets yet. Uploaded images, videos and audio appear here.',
      '复制路径': 'Copy path',
      '删除': 'Delete',
      '路径已复制': 'Path copied',
      '场景大纲': 'Scene outline',
      '从源码中读取 Sequence 结构；点击场景可跳到对应起始帧。': 'Sequence structure read from the source; click a scene to jump to its first frame.',
      '解析器：{parser}': 'Parser: {parser}',
      '正则回退': 'regex fallback',
      '正在解析场景…': 'Parsing scenes…',
      '这个组件里没有发现 Sequence；可以在属性面板调整画布参数。': 'No Sequence found in this component; adjust the canvas in the properties panel.',
      '场景 {index} · {label}': 'Scene {index} · {label}',
      '起始 {from} 帧 · 持续 {duration} 帧': 'starts at frame {from} · lasts {duration} frames',
      '{count} 帧': '{count} frames',
      '还没有可解析的场景': 'No scenes to parse yet',
      '时间轴 / 关键帧编辑': 'Timeline / keyframe editing',
      '当前选中：场景 {index}。修改 Sequence 的起始帧和持续帧，保存后会写入源码并记录为可回滚变更。': 'Selected: scene {index}. Change a Sequence\'s start frame and duration; saving writes to the source and records a revertable change.',
      '起始帧': 'Start frame',
      '持续帧': 'Duration (frames)',
      '应用场景时间': 'Apply scene timing',
      '属性面板': 'Properties',
      '宽度': 'Width',
      '高度': 'Height',
      '帧率（帧/秒）': 'Frame rate (fps)',
      '总帧数': 'Total frames',
      '常用帧率': 'Common frame rates',
      '应用属性': 'Apply properties',
      '会修改 Root.tsx 中当前 Composition 的 width / height / fps / durationInFrames，并记录为一次可回滚变更。': 'Updates width / height / fps / durationInFrames of the current Composition in Root.tsx and records a revertable change.',
      '自然语言微调': 'Natural-language fine-tuning',
      '描述你想怎么调整画面，例如：「让标题在一秒内放大进入」「整体换成暖色调」…': 'Describe the change you want, e.g. "zoom the title in over one second" or "switch to warm colors"…',
      '发给智能体': 'Send to agent',
      '按 Ctrl + Enter 快速发送。智能体会修改代码，左侧实时预览会在 2~3 秒内自动重建。': 'Ctrl + Enter sends. The agent edits the code and the live preview on the left rebuilds within 2–3 seconds.',
      '常用指令': 'Common requests',
      '收起指令': 'Hide requests',
      '展开全部指令（{count}）': 'Show all requests ({count})',
      '当前工程': 'Current project',
      '帧率': 'Frame rate',
      '合成': 'Composition',
      '工作流': 'Workflow',
      '在左侧预览里看画面，用底部滑杆挑帧。': 'Watch the preview on the left and scrub frames with the slider below.',
      '把想改的地方用自然语言说给智能体。': 'Tell the agent in plain language what to change.',
      '实时预览确认效果，满意后导出成片。': 'Check the result in the live preview, then export when happy.',
      '最近发送': 'Recently sent',
      '画幅比例': 'Aspect ratio',
      '输出分辨率': 'Output resolution',
      '自定义画幅': 'Custom canvas',
      '当前输出：{width} × {height}。先选比例，再选清晰度；下方可手动微调。': 'Current output: {width} × {height}. Pick a ratio, then a resolution; fine-tune below.',
      '宽度（像素）': 'Width (px)',
      '高度（像素）': 'Height (px)',
      '应用画幅': 'Apply canvas',
      '应用后智能体会修改 Composition 的宽高，实时预览会自动重建。': 'The agent updates the Composition size and the live preview rebuilds automatically.',
      '工程': 'Project',
      '项目目录': 'Project folder',
      '浏览': 'Browse',
      '入口文件': 'Entry file',
      '合成编号': 'Composition ID',
      '读取工程信息': 'Read project info',
      '已选择父目录：{path}': 'Parent folder set to {path}',
      '已切换项目目录：{path}': 'Switched to {path}',
      '已识别 {count} 个合成：': 'Found {count} composition(s): ',
      '{id}（{width}×{height} · {fps} 帧/秒 · {duration} 帧）': '{id} ({width}×{height} · {fps} fps · {duration} frames)',
      '未能读取工程信息：{message}': 'Could not read project info: {message}',
      '未知原因': 'unknown reason',
      '画幅建议': 'Canvas tips',
      '横屏': 'Landscape',
      '课程、演示、B 站长视频。': 'Courses, demos and long-form videos.',
      '竖屏': 'Portrait',
      '抖音、视频号、Reels 短视频。': 'Short videos for TikTok, Reels and the like.',
      '方形': 'Square',
      '小红书、朋友圈、图文卡片。': 'Social cards and image posts.',
      '提示词库': 'Prompt library',
      '内置预设 + 我的提示词，点击填入微调输入框；本地导入可永久保存到用户数据目录。': 'Built-in presets plus your own prompts; click to insert into the fine-tuning box. Imported files are saved permanently in your user data folder.',
      '搜索提示词…': 'Search prompts…',
      '正在读取提示词库…': 'Loading prompt library…',
      '没有匹配的提示词文档': 'No matching prompt documents',
      '临时文件': 'Temporary file',
      '我的预设': 'My preset',
      '预设文档': 'Preset',
      '内置预设': 'Built-in preset',
      '{source} · {count} 字': '{source} · {count} chars',
      '填入微调输入框': 'Insert into fine-tuning box',
      '复制内容': 'Copy content',
      '导入本地提示词': 'Import a local prompt',
      '保存到我的提示词库': 'Save to my prompts',
      '仅本次使用': 'Use once',
      '支持 Markdown / 纯文本，最大 512 KB。保存版写入用户数据目录（升级不覆盖）；临时版仅当前页面有效。': 'Markdown or plain text, 512 KB max. Saved prompts go to your user data folder (kept across upgrades); temporary ones last for this page only.',
      '渲染队列': 'Render queue',
      '渲染队列（{count}）': 'Render queue ({count})',
      '队列空闲。渲染中再次点击渲染会自动排队。': 'Queue idle. Clicking render while busy queues the job automatically.',
      '取消': 'Cancel',
      '渲染第 {frame} 帧': 'Rendering frame {frame}',
      '渲染历史': 'Render history',
      '渲染历史（{count}）': 'Render history ({count})',
      '读取中…': 'Loading…',
      '刷新历史': 'Refresh history',
      '还没有成片或单帧记录。': 'No videos or stills rendered yet.',
      '成片': 'Video',
      '单帧': 'Still',
      '{kind} · {size}': '{kind} · {size}',
      '下载': 'Download',
      '诊断': 'Diagnostics',
      '正常': 'OK',
      '最近错误：': 'Last error:',
      '无': 'none',
      '导出确认': 'Export confirmation',
      '已确认导出。修改代码或发送微调后会重新变为草稿。': 'Export confirmed. Editing the code or sending a fine-tune turns it back into a draft.',
      '最终导出前需要在这里确认。确认后仍可修改，每次修改都会自动撤销批准。': 'Confirm here before the final export. You can still make changes; each change automatically revokes the confirmation.',
      '确认并导出成片': 'Confirm and export video',
      '变更记录（{count}）': 'Changes ({count})',
      '代码变更': 'Code change',
      '查看 Diff': 'View diff',
      '回滚': 'Revert',
      '新增': 'added',
      '已删除': 'deleted',
      '修改': 'modified',
      '{before} → {after} 行': '{before} → {after} lines',
      '运行状态': 'Runtime',
      '当前任务': 'Current job',
      '空闲': 'Idle',
      '渲染单帧': 'Render still',
      '下载成片': 'Download video',
      '下载单帧': 'Download still',
      '步骤记录': 'Step log',
      '全部': 'All',
      '渲染': 'Render',
      '异常': 'Errors',
      '清空本地记录': 'Clear local log',
      '还没有步骤记录': 'No steps recorded yet',
      '修改代码或发送微调后，这里会显示每一步的进度。': 'Progress of every step appears here after code changes or fine-tunes.',
      '新建 Remotion 项目': 'New Remotion project',
      '项目名称': 'Project name',
      '父目录': 'Parent folder',
      '选择或输入父目录，例如 C:\\Users\\you\\Videos': 'Choose or type a parent folder, e.g. C:\\Users\\you\\Videos',
      '选择模板': 'Template',
      '正在创建…': 'Creating…',
      '创建项目': 'Create project',
      '{width} × {height} · {seconds} 秒': '{width} × {height} · {seconds}s',
      '{width} × {height} · {frames} 帧': '{width} × {height} · {frames} frames',
      '变更 Diff': 'Change diff',
      '{count} 个文件 · {time}': '{count} file(s) · {time}',
      '关闭': 'Close',
      '没有可展示的 diff。': 'No diff to show.',
      '选择一个目录': 'Select a folder',
      '上级目录': 'Parent folder',
      '刷新': 'Refresh',
      '正在读取目录…': 'Reading folder…',
      '这个目录下没有子文件夹': 'This folder has no subfolders',
      '使用此目录': 'Use this folder',
      '确认导出成片': 'Confirm video export',
      '确认导出成片？': 'Export the video?',
      '导出会用 Remotion CLI 渲染全部帧，生成 MP4。导出期间不能修改项目。': 'Remotion CLI renders every frame to an MP4. The project cannot be edited while exporting.',
      '{fps} 帧/秒': '{fps} fps',
      '时长': 'Duration',
      '{seconds} 秒': '{seconds}s',
      '当前阶段：{phase}。确认后会记录「用户已确认导出」，若之后修改代码会自动撤销批准。': 'Current stage: {phase}. Confirming records "export approved by user"; later code changes revoke it automatically.',
      '再改改': 'Keep editing',
      '确认导出': 'Confirm export',
      '读取变更详情失败：{message}': 'Failed to load change details: {message}',
      '读取变更详情失败': 'Failed to load change details',
      '请先选择项目目录': 'Choose the project folder first',
      '队列任务多次失败，已移除': 'Queued job failed repeatedly and was removed',
      '项目正在被另一个对话使用': 'This project is in use by another conversation',
      '同一项目同一时间只允许一个对话编译或渲染。请等另一个对话完成，或换一个项目目录。': 'Only one conversation can build or render a project at a time. Wait for the other conversation to finish, or switch to another project folder.',
      '正在准备实时预览': 'Preparing the live preview',
      '首次编译需要几秒，之后修改代码会自动更新': 'The first build takes a few seconds; later code changes update automatically',
      '诊断信息已复制': 'Diagnostics copied',
      '复制诊断信息': 'Copy diagnostics',
      '复制失败': 'Copy failed',
      '已用时': 'Elapsed',
      '三维场景': '3D Scene',
      '代码合成配乐并卡点': 'Synthesize a score and cut on the beat',
      '请用 scripts/make-audio.mjs 合成一段配乐（BPM 由你根据画面节奏决定），让标题动画和转场都落在拍点上，并让画面随节拍轻微起伏。': 'Use scripts/make-audio.mjs to synthesize a music bed (pick the BPM from the pacing of the visuals), put the title animation and transitions on the beat, and make the picture pulse gently with it.',
      '由 scripts/make-audio.mjs 合成的配乐，修改 src/score.json 后会自动重新生成': 'Score synthesized by scripts/make-audio.mjs. Edit src/score.json and it is regenerated automatically.',
      '正在安装依赖 {clock}': 'Installing dependencies {clock}',
      '正在安装依赖（npm install）': 'Installing dependencies (npm install)',
      '正在预下载渲染用浏览器（约 130 MB，仅此一次）': 'Downloading the render browser (~130 MB, one-time)',
      '首次安装需要 1–3 分钟，取决于网络；完成后会自动编译预览。': 'The first install takes 1–3 minutes depending on the network; the preview builds automatically afterwards.',
      '取消安装': 'Cancel install',
      '安装依赖': 'Install dependencies',
      '项目缺少依赖：点击安装，或在项目目录运行 npm install': 'Dependencies are missing: click Install, or run npm install in the project folder',
      '依赖安装失败': 'Dependency install failed',
      '依赖安装失败：{message}': 'Dependency install failed: {message}',
      '安装完成后会自动编译预览': 'The preview builds automatically once the install finishes',
      '创建后自动安装依赖（npm install）': 'Install dependencies after creating (npm install)',
      '会创建一个完整可渲染的 Remotion 工程，并自动在后台安装依赖（npm install，首次约 1–3 分钟）。': 'Creates a complete, renderable Remotion project and installs its dependencies in the background (npm install, 1–3 minutes the first time).',
      '项目已创建：{path} · 正在安装依赖…': 'Project created: {path} · installing dependencies…',
    };
    const t = (zh, params) => fillParams(currentLanguage() === 'en' ? (EN[zh] ?? zh) : zh, params);
    const HOST_EN = {
      '项目已创建，依赖尚未安装': 'Project created; dependencies are not installed yet',
      '未找到 npm：请安装 Node.js（自带 npm）后重新启动 DSH': 'npm not found: install Node.js (it ships npm) and restart DSH',
      '预览或渲染正在运行，请稍后再安装依赖': 'A preview or render is running; install dependencies later',
      '安装完成后仍未找到 @remotion/cli，请检查项目的 package.json': 'Install finished but @remotion/cli is still missing; check the project package.json',
      '◆ 已取消安装依赖': '◆ Dependency install cancelled',
      '◆ 已取消（依赖已安装，浏览器未预下载）': '◆ Cancelled (dependencies installed, browser not pre-downloaded)',
      '✖ 安装完成但未找到 @remotion/cli，请确认 package.json 依赖': '✖ Install finished but @remotion/cli was not found; check the package.json dependencies',
      '◆ 编译实时预览…': '◆ Building live preview…',
      '◆ 用户已确认导出成片': '◆ Export confirmed by user',
      '工程里没有注册任何 Composition': 'No Composition is registered in this project',
      '请先绑定项目目录': 'Bind a project folder first',
      '导出未获确认：请先在 MilkyFrog-Remotion 的审查页确认导出': 'Export not confirmed: confirm it in the MilkyFrog Review tab first',
      '导出未获确认：请先确认导出': 'Export not confirmed: confirm the export first',
      '实时预览尚未就绪或存在错误，请修复预览后再确认导出': 'Live preview is not ready or has errors; fix the preview before confirming the export',
      '只支持 .md / .txt 提示词文件': 'Only .md / .txt prompt files are supported',
      '文件名不合法': 'Invalid file name',
      '文件内容为空': 'The file is empty',
      '文件过大（最大 512 KB）': 'File too large (512 KB max)',
      '文件过大': 'File too large',
      '内置提示词不可删除': 'Built-in prompts cannot be deleted',
      '只能删除用户提示词': 'Only user prompts can be deleted',
      '未知项目模板': 'Unknown project template',
      '父目录必须是绝对路径': 'Parent folder must be an absolute path',
      '项目名称不能为空': 'Project name must not be empty',
      '项目名称不合法': 'Invalid project name',
      '预览或渲染正在运行，请稍后再回滚': 'A preview or render is running; revert later',
      '实时预览正在编译，请稍候再渲染': 'Live preview is building; render later',
      '实时预览正在编译，请稍候再导出': 'Live preview is building; export later',
      '项目正在被另一个对话使用，请稍后再试': 'The project is in use by another conversation; try again later',
      '已有渲染任务正在进行': 'Another render is already running',
      '属性面板更新 Composition': 'Composition updated from the properties panel',
      '时间轴调整场景': 'Scene adjusted in the timeline',
      '文件在编辑期间被修改，请重试': 'The file changed during the edit; try again',
      '场景解析失败': 'Scene parsing failed',
      '场景序号不合法': 'Invalid scene index',
      '场景标签解析失败': 'Could not locate the scene tag',
      '场景不存在': 'Scene not found',
      '深色背景 + 霓虹光晕，标题随代码合成的配乐卡点跳动。': 'Dark background with neon glow — the title pulses to a code-synthesized beat.',
      'Three.js 光柱阵列随配乐起伏，镜头环绕，适合科技感片头。': 'A Three.js pillar field that swells with the music and an orbiting camera — tech openers.',
      '高饱和竖版构图，适合短视频、朋友圈、小红书。': 'Saturated vertical layout for short videos and social posts.',
      '黑金极简风格，适合新品预告、产品展示。': 'Black-and-gold minimalism for product teasers and showcases.',
    };
    const HOST_PATTERNS = [
      [/^◆ 安装依赖 npm install（(.+)）$/, '◆ Installing dependencies: npm install in $1'],
      [/^✔ 依赖安装完成 (\d+m\d+s)$/, '✔ Dependencies installed in $1'],
      [/^✖ npm install 失败（退出码 (-?\d+)）：(.*)$/, '✖ npm install failed (exit code $1): $2'],
      [/^✖ npm install 失败（退出码 (-?\d+)）$/, '✖ npm install failed (exit code $1)'],
      [/^npm install 退出码 (-?\d+)$/, 'npm install exit code $1'],
      [/^◆ 预下载渲染用浏览器（remotion browser ensure）$/, '◆ Pre-downloading the render browser (remotion browser ensure)'],
      [/^○ 浏览器预下载未完成（首次渲染时会自动下载）：(.*)$/, '○ Browser pre-download incomplete (it downloads on the first render): $1'],
      [/^- …（另 (\d+) 行）$/, '- … ($1 more lines)'],
      [/^\+ …（另 (\d+) 行）$/, '+ … ($1 more lines)'],
      [/^◆ 代码变更 (\d+) 个文件（快照过大，未保存回滚副本）$/, '◆ Code changed in $1 file(s) (snapshot too large, no rollback copy)'],
      [/^◆ 代码变更 (\d+) 个文件(.*)$/, '◆ Code changed in $1 file(s)$2'],
      [/^◆ 已回滚到「(.+)」变更之前$/, '◆ Reverted to the state before the change at $1'],
      [/^✔ 实时预览已就绪 (\d+)s$/, '✔ Live preview ready in $1s'],
      [/^✘ 实时预览编译失败：(.*)$/, '✘ Live preview build failed: $1'],
      [/^◆ 新建项目 (.+)（模板：(.+)）$/, (_match, name, title) => `◆ New project ${name} (template: ${t(title)})`],
      [/^◆ 素材已上传：(.*)$/, '◆ Asset uploaded: $1'],
      [/^◆ 素材已删除：(.*)$/, '◆ Asset deleted: $1'],
      [/^◆ 已更新 ([^：]+)：(.*)$/, '◆ Updated $1: $2'],
      [/^◆ 时间轴调整场景 (\d+)$/, '◆ Scene $1 adjusted in the timeline'],
      [/^◆ 微调 → agent: (.*)$/, '◆ Fine-tune → agent: $1'],
      [/^当前有任务运行中（(.+)），请稍后再确认导出$/, 'A job is running ($1); confirm the export later'],
      [/^目录已存在且不为空：(.*)$/, 'Folder already exists and is not empty: $1'],
      [/^文件过大（最大 (\d+) MB）$/, 'File too large ($1 MB max)'],
      [/^找不到组件 (.*) 的源文件$/, 'Source file for component $1 not found'],
      [/^(.*)\.(\w+) 不是字面量，按页面实际值为准$/, '$1.$2 is not a literal; the value shown in the panel is used'],
      [/^场景 (\d+)$/, 'Scene $1'],
      [/^预览或渲染正在运行，请稍后再(修改|调整|回滚)$/, (_match, action) => `A preview or render is running; ${action === '回滚' ? 'revert' : action === '调整' ? 'adjust the scenes' : 'edit the composition'} later`],
    ];
    const tHost = (text) => {
      if (typeof text !== 'string' || text === '' || currentLanguage() !== 'en') return text;
      const exact = HOST_EN[text];
      if (exact !== undefined) return exact;
      for (const [pattern, replacement] of HOST_PATTERNS) {
        if (pattern.test(text)) return text.replace(pattern, replacement);
      }
      return text;
    };
    const MASCOT_DATA_URI = 'data:image/webp;base64,UklGRtoMAABXRUJQVlA4WAoAAAAQAAAAXwAAXwAAQUxQSOcDAAABoEVtmyFJ+uKPHM/atm3btm3btm3zyrZtjG3bnvjj/5adiDh7HRETgAZKAcAte+h5d7z565hRo4d+8OZrVx+76cIApHBI3ztg8ZPv/G0CS1r/R49cGoB3iYkA6905iiRNVaOZWdSokSSnvXLsgoBPyXlgx/cCqSEay8agJPue3x5OkhFgrVdIBmPFpkp2PtrBJyJwV8ykqbHOqOSHK6BIwmOJN0ll7VE5fFv4BDyW6sRgbGLgpKPhG+exVCcGNjSSZ6BomGCpTgxsbIxzd4RvlGCJTlQ2OHLCNpAGOWn9MQMbrRzcUVxzPJ5gYMOVN8E3xmN7qjXNom4KaYhz7TszsvHKb8S5ZngcQ2WCyn3hm+GKXy2RDyGN8NiNkUna7I3gmyB4mSGNwLtQNECw/FRaGpED54Grr8CpVCZq3Bq+Po8XLaQS7DIUtTnMM4wxFeW7kNoEm9OYqnHkfHB1FTiNmtCc5SH13c+QDCP3hK9L8BE1ncA7UdTk0KYvYzrKzyA1CVadQ0vpu9o8dmdkusYR88LVU+BihqSmLVnfVUnRbCv4ejzuTytyn7oE71NTCrwCRS3O+V8Z07qyLnQYRUvrcfhaBCtNT0v5IaQWj81pTOtzuDpcgcOoSRlHzgtXlfcCuOsYkiLjBlKIeF/OOwDzLIi3qGkpj8K/+5Y5AXZ6+Kvho36YwcSN3d/99uuvb9wcENcCAXb8gJn9fl9A/kPQ4S7SgkZTSy/qP418rAPkXzyW+5mmzKxG/rIcPADBct0YmOHAbstBIFiuGwOzHNhtEYi0+Y6BmQ58XQSnci6zHXg4Fh5oMV9qv7W+kJEZN9vrE9OcKW8dRstZ5Pdj8mYcMyp7Y3I39FeLOVN77UFqzozHrD/TLF/RBi+IRxjyFXgJ3LITGXOl/GUeERwyV2OelJPWhMDjUlrMkTIcAg84j8uUITsWOPEwePxTsM9ARstLJH9cFx7/7rHYi8xr5LRrO8Djvz1wzhzLSOTPawKClkqBWxiyETloCRQOLW8lh2dE+T4KlC3cNRmJ7FvAlRG8Sc2GcfT8pRzmGULLBiP3gC8hWH5uTgIvQFFqXc3LY6UKHExlPpUfQUrdwJCRyO4oW+DBzHSp4L7MdK3g/v9992amWwUnULPyRymPjcwyEvgSfAmHRSfTcnI9ihJw+I6aj8id4csUuIUhG8axC8GVEWxolo3Al+BR1rk2vS3mIvLACuBxPjUT0bq3dq6cc/MMspgH5cXwqNDjXGoWog1fwLkqnLTrxJgD5cXwqNRjZ6qlp/y2nbhq4PEsY3IWZ28Cj4qdzNudMTXlo/Co3GPPkJpx1LJOWgYAVlA4IMwIAAAwKwCdASpgAGAAPikQhkIhoQuOPrIMAUJaADMi21Jl7v+Rn5AfLbXP7N+Cf3Q6W0zfYJ+w+2nts+KT0/PNH+zv7d+1F6mvQA/VzrWv2j9gD9gPTG/b34KP2u/cj4Av2J//Waq/hB+kvgH5fr2gypfe5/sfyq5qu4z/2HIrTKP6p5++dn6Q/7HuCfyb+mf6f7fvAj6LX62NPuIK+owelib6YN7N8fa81J6kjKepwA/lmxTAlh/IpueJ0ngIPEi6o+9HoJVoYbcO8Ol5pCKokaPZF2Jr2mGP+tQ0PYvIzvVq3If1pJlf7e76Zl4zLWADTUCRNdKlEiZM/Xrbrkczh0LP+mwkhy+xQQ0Bn2piY9rtpf8ITMYefel3axV7r+Og6v8m/SpwmHzawl05UTETAJxf26gAdzn7LUArmu8yQKKkInKn68dOMz6he+RXqC5Oq+cJQsV3LR9AG30jlua6Xl52cEAA/v+rUVN0V7yVxXyCBekuQ9tg/F7O6Dvb9rdn77xJeb54A467j39F/3MjdZ12J1wK8z+vgLbJI/O7CnVl5ztsyJ1z+8z+SnkEBLZTnLyDDJPBkoecL3P1iUTY/O6Qz6mD7erMzcKxCMBp1E786UdSVNx4mh140e6MGwvSu3+br5sRMg5GTpTL1LhX82unAPg3fkvh8qKj2Jolncd4VvuX97dqq2+c60uf+RwFHQklgG6nmCjIYSeDpbV/8FK5JzVCzLZjCZiU/9DTWd/UQKQRlQbp+ecJdybs+JjjYn3F2LxYuMAgoiyOm8HMJ1t0+n/8kvALb/NwLjh78Cqtn3VYrDBDWTPcbtd0CpXhXwJXh57kPYy7MAT692Y19bxiUBaWGOBvrZ0pWOmmF9onaSMP4MVgeuZOjRLCTMd24XFcJowct65+/yCcf5gElLtdDA3yrJYU3sZ++9l/kXmMY3C8S2d+VE6z0ieYKTYhoqz0nqyd4PmlGHP5EemAL5YN18LyDg5BcPCZty+okuXvEBtUt9n5Pq6RmL+023/8iO4R5OHhX522P/Q7Q/w7Dy4jkTFDwzZRdi6+i+FwrBfn0TwSzwbM6mY0Wf/+cn8qNXaLFG+QzzEGaksRc/f6mGfUnifXlf/5QH/Qo/8h7//df6KqUrWMp77iJ0GoHPMMRgkt+ycgpup08J4FUPQNCH80Iv5ITELheKgf/78kdu70x9NiPd6kJ10iUgYlGdNvRVf72zanGWFJZjm2W3/fcpURl6ps0ndWK5evhPiVug6vzF0/P6TPOh2z5GkLMC3XEJqs4VpP4eBPJxH2TxX/0oSJiMfQK+GRqC1ns9go6t+/v0rU4Tl3kiASiJK8+u6vexKOPa+TnAvXO+aaS44Xy/s19EvSFlQMGW9dEsJxszLbzHiwMsRAP69YPla5vj2CRK3aCg5wnVVCZZTdtHKZI8ytQIA2umavA6i8W9/+ej3RvRqJUHlPlajqMFgnSKVTPlOtWfYkwe2M1mRIG1gAglGzsjpW32zm/OX393Wf+Ilo36bxrPFrvNmU8tC1Ww3Tj39YbJ5j/T1TXdKMzLMQhfOaVd73aiCgKk4G6MdIwOMI4eg1iXmocNVz4ne++J16Jv9uAj++bai1rtBmgq8AeFPznhWFLm/Vb3qS2X7T0xvDPUTW9PKK0K/ifvKSofinFKqkqfwn3WKCd1cxb3pjrbK/N+e32ytVcy0cff/3+45QGATEBPb+I/L6c5Hj4e01o4Eo5NogOLjXs4mtz7mGIfyldM5wBgJNUbv5iPs+/dX1Y0x0L0Kuhf7DJZgxOhN0HNj+kvFW5jOWNpKhwLZ2jVnFxYQAOqbp8y6idvKfH4xCyvnlkujDx9q06na92BjZUFPB7mjxOC9Vv5LYQ6W/0VUfotz6BW4Vz1fadCf+YytMPVZgsi67prVvSFZLTZE9/3mFrPsk7W2JSIz0tzcCBwsqnsBa5xfpW2P7Rte4BICZD3QJiW4pwmsqxNg/6d3/n/L/P2AhcFwwPE7JVafh5ECk26le7kzwvg/lc3gLJgTJySsrPJaOERH542aumY2q6w8e5/DdOsrvhMOyG+WCwhbu/u8KQdJcS3KeKoQ7F6lEYc3fYqb75UAgsI6jhYjwGBT/wv7wVj6bKC5iHv7jx/FU1/8PzKgnNK6wcG+42adRZ7RhuRnCp13hkTczY1sGrszwZsv1X0IepO2ekfnauMNJjThWejbXe2a+YqO2l0q5kMqcp8j8txOb6LqrC/Epj/NtnjusE2eLISRtQCJZNXnT8uFRgU9svSG/Gd9Eq3BGm/6pHS6jUpS1mQ9ZJEBHmH50OwXZohw1YG68yDNcn0/R9WYjkXHwLDx3Ow4zVQ3TUsh9aylAT3YiqA7594WNVcV50kZMCOMjd/6zyQEvzaw6qaxP9Jiw6EmQ9kSTjgxXsN4vxhksAGI6Hn9fakF/vChBGPY2s1vfeJGBeiPncrf96ukUa54lvBfiOcg20NZEDK/Ikr8D+ok0uGWcDFyTSFHiPtn4ZOKvoAleLqK5tmswtXrWhlqlY93jvPOu63bw59Q8idQjCjhfN4I5//tG2xRIDEGwKWSwi0/IaVgfUmMiWxQj2dTY8mna0S8bLaeLoYk6Khzv6R1CqK/o7ntq9bQzz1Q0NW1V7UQXsxMJZXLk0Gj2PDh4H9OdNUa8btsJdPCN31WKRDi1V3SEFPsbI/iUdwNaa6bRQDVwMfkeebGquTlm30g5VQYiC9RDnDdRr0wGyQV6YCd25hW/9drLhxHfiDzqDSM2gjR05MXFKhyS87lL9JSXyA6Z/kf9gyQRtDVhmhOzp/sWsfq6CfwOlGfZGqbN1Nv/IMlw3dRV0Nx3HUFEyIwjkOlhioNXvZAasaG6Nx3Fryoba/gIIjvcqoMjBd4+766YEUS4ko7rXdRp3dYo0Bts1I06X8ErbZktegj/P8BbsFrjLpPSWW/BoS7jSK9Kgk66VdvReWKFkr9wKy1sP/xXfUNZpWgNj2BdJgA7Iwvh6QQuHUAAAA==';
    const PHASES = {
      empty: { label: '空项目', color: '#646d92' },
      draft: { label: '草稿', color: '#4be1ff' },
      preview_ready: { label: '预览就绪', color: '#56f39a' },
      iterating: { label: '修改中', color: '#ffd44d' },
      approved: { label: '已批准导出', color: '#a78bfa' },
      rendering: { label: '导出中', color: '#ff5aa8' },
      done: { label: '已完成', color: '#56f39a' },
    };

    /** Replace the text-only View tab label with the mascot + label. */
    const decorateViewTab = () => {
      for (const tab of document.querySelectorAll('[data-conversation-tabs] button[role="tab"]')) {
        const label = tab.querySelector('span');
        if (!label || !label.textContent || !label.textContent.includes('MilkyFrog')) continue;
        // React 切换 active 状态时会重写 button 的 className，class 可能被抹掉；
        // 每次观察都补回来，避免图标丢失尺寸约束后变成原始尺寸。
        tab.classList.add('rms-tab-mascot');
        label.style.display = 'inline-flex';
        label.style.alignItems = 'center';
        label.style.gap = '5px';
        let image = label.querySelector('img.rms-tab-mascot-img');
        if (!image) {
          label.textContent = '';
          image = document.createElement('img');
          image.className = 'rms-tab-mascot-img';
          image.src = MASCOT_DATA_URI;
          image.alt = '';
          image.draggable = false;
          label.appendChild(image);
          label.appendChild(document.createTextNode('MilkyFrog'));
        }
        image.style.width = '16px';
        image.style.height = '16px';
        image.style.objectFit = 'contain';
        image.style.flex = 'none';
      }
    };

    const ASPECTS = [
      { id: 'landscape', label: '横屏宽屏', note: '16 : 9', ratio: 16 / 9, color: '#4be1ff' },
      { id: 'portrait', label: '竖屏短视频', note: '9 : 16', ratio: 9 / 16, color: '#ff5aa8' },
      { id: 'square', label: '方形方图', note: '1 : 1', ratio: 1, color: '#56f39a' },
      { id: 'vertical', label: '竖版内容', note: '4 : 5', ratio: 4 / 5, color: '#ffd44d' },
    ];

    const RESOLUTIONS = [
      { id: '720', label: '720P', shortEdge: 720, color: '#ffd44d' },
      { id: '1080', label: '1080P', shortEdge: 1080, color: '#4be1ff' },
      { id: '1440', label: '2K', shortEdge: 1440, color: '#a78bfa' },
    ];
    const FPS_PRESETS = [24, 25, 30, 50, 60];

    const dimensionsFor = (aspect, shortEdge) => {
      if (aspect.ratio >= 1) return { width: Math.round(shortEdge * aspect.ratio), height: shortEdge };
      return { width: shortEdge, height: Math.round(shortEdge / aspect.ratio) };
    };

    const QUICK_PROMPT_GROUPS = [
      {
        id: 'visual', title: '画面与构图', color: '#4be1ff',
        items: [
          { label: '电影感构图', featured: true, text: '请把画面构图调整得更有电影感：主体放在三分线附近，前景、中景、背景有层次，留白得当，不要死板居中。' },
          { label: '主体更突出', featured: true, text: '请把画面主体放大并突出，占据画面约 60%，背景适当虚化或简化，让第一眼就能看到主体。' },
          { label: '多留白', text: '请增加画面留白，减少装饰元素，让标题和主体有呼吸空间，不要堆满画面。' },
          { label: '加前景层次', text: '请在画面前景加入轻微运动的光斑、粒子或几何形状，制造空间层次，但不要遮挡主体。' },
          { label: '背景更干净', text: '请简化背景：去掉多余装饰和杂乱元素，只保留与主题相关的两个层次，让主体更清楚。' },
          { label: '镜头缓慢推近', text: '请给画面加一个非常缓慢的推近镜头，幅度控制在 8% 左右，让画面有电影感但不晃动。' },
        ],
      },
      {
        id: 'motion', title: '动画与节奏', color: '#ff5aa8',
        items: [
          { label: '加一个入场动画', featured: true, text: '请给标题加一个 0.8 秒的入场动画：从下方 40px 弹入，带轻微 overshoot，然后稳定，不要所有元素同时出现。' },
          { label: '节奏更快', featured: true, text: '请把整体节奏加快：减少每个画面的停留时间，让元素更快进入和退出，但重要文字至少保留 1.2 秒。' },
          { label: '依次出现', text: '请让画面元素按“主标题 → 副标题 → 装饰元素”的顺序依次出现，每个间隔 0.15–0.25 秒。' },
          { label: '呼吸感', text: '请给静止画面加入非常轻微的呼吸运动：整体缩放 1–2%，或上下漂浮 1–3px，不要明显晃动。' },
          { label: '结尾定格', text: '请在结尾让画面稳定停留 1 秒，所有元素停止运动，给观众一个明确的收束。' },
          { label: '更自然的缓动', text: '请把所有动画改成更自然的缓动：使用 Easing.out(Easing.cubic) 或 spring()，不要线性移动。' },
        ],
      },
      {
        id: 'type', title: '文字与字幕', color: '#ffd44d',
        items: [
          { label: '标题更醒目', featured: true, text: '请把主标题做得更醒目：加大字号、提高对比度、增加字重，并让副标题明显弱于主标题。' },
          { label: '字幕居中', featured: true, text: '请把字幕改到画面底部居中，距离底边至少 8% 高度；每行不超过 18 个中文字符。' },
          { label: '字幕逐字出现', text: '请让字幕逐字出现，阅读速度控制在每秒 4–6 个汉字，出现时淡入 0.2 秒，消失时淡出 0.2 秒。' },
          { label: '字体更粗', text: '请把标题和重点文字的字重调得更粗，使用 700–900 字重，正文和副标题保持 400–500。' },
          { label: '副标题弱化', text: '请降低副标题的视觉权重：字号约为主标题的 1/2，颜色降低一档亮度，不要抢主标题。' },
          { label: '文字加底板', text: '请给复杂背景上的文字加一层半透明底板或柔和阴影，保证文字清晰可读，但不要遮挡画面主体。' },
        ],
      },
      {
        id: 'color', title: '配色与风格', color: '#56f39a',
        items: [
          { label: '配色更活泼', featured: true, text: '请把配色改得更活泼：使用粉、橙、青、紫的糖果渐变和彩色纸片，但控制饱和度，避免刺眼。' },
          { label: '改成暖色调', text: '请把整体色调改成暖色：橙、粉、暖黄为主，降低蓝色和紫色面积，营造温暖柔和的氛围。' },
          { label: '高级黑白', text: '请把画面改成黑白灰的高级风格：低饱和、强对比、细线条、大量留白，不要出现鲜艳颜色。' },
          { label: '霓虹赛博', text: '请把画面改成霓虹赛博风：深色背景、青色和紫色霓虹光、网格和扫描线，发光不要过量。' },
          { label: '渐变更有层次', text: '请让渐变更有层次：使用三段以上颜色过渡，并在画面中加入同色系的柔和光斑，避免单调平面。' },
          { label: '降低饱和度', text: '请降低整体饱和度，让颜色更柔和高级，同时保留主色和强调色的对比。' },
        ],
      },
      {
        id: 'sound', title: '声音与转场', color: '#a78bfa',
        items: [
          { label: '代码合成配乐并卡点', text: '请用 scripts/make-audio.mjs 合成一段配乐（BPM 由你根据画面节奏决定），让标题动画和转场都落在拍点上，并让画面随节拍轻微起伏。' },
          { label: '加轻快背景乐', featured: true, text: '请给视频加一段轻快的背景音乐，音量控制在人声的 30%–40%，开头 0.5 秒淡入，结尾 1 秒淡出。' },
          { label: '加点击音效', text: '请在文字出现和画面切换处加轻微的点击/弹出音效，不要每个元素都加，保持克制。' },
          { label: '淡入淡出', text: '请使用淡入淡出或轻微推拉转场，每个转场 0.3–0.5 秒，整支视频只使用一种主要转场方式。' },
          { label: '转场更快', text: '请把转场速度加快到 0.25–0.35 秒，让节奏更利落，但不要出现闪烁或突兀的跳切。' },
          { label: '音乐结尾淡出', text: '请在结尾 1 秒让音乐自然淡出，最后一个画面停留 1 秒后再结束。' },
        ],
      },
    ];

    const QUICK_PROMPTS_FLAT = QUICK_PROMPT_GROUPS.flatMap((group) => group.items.map((item) => ({ ...item, group: group.title, color: group.color })));
    const FEATURED_PROMPTS = QUICK_PROMPTS_FLAT.filter((item) => item.featured === true);

    const CSS = `
.rms-root {
  --rms-bg: #0a0c16;
  --rms-bg-soft: #0e1120;
  --rms-panel: #111527;
  --rms-panel-2: #161b31;
  --rms-line: #262c4a;
  --rms-line-strong: #39436b;
  --rms-line-soft: #1d2238;
  --rms-ink: #eef1ff;
  --rms-ink-dim: #9aa3c7;
  --rms-ink-faint: #646d92;
  --rms-cyan: #4be1ff;
  --rms-pink: #ff5aa8;
  --rms-green: #56f39a;
  --rms-yellow: #ffd44d;
  --rms-purple: #a78bfa;
  display: flex; flex-direction: column;
  width: 100%; min-height: 0; box-sizing: border-box;
  overflow: hidden; position: relative;
  color: var(--rms-ink);
  font-family: 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', system-ui, sans-serif;
  background-color: var(--rms-bg);
  background-image:
    radial-gradient(900px 420px at 8% -10%, rgba(75, 225, 255, 0.10), transparent 62%),
    radial-gradient(760px 420px at 100% 110%, rgba(255, 90, 168, 0.10), transparent 60%),
    linear-gradient(rgba(255,255,255,0.022) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255,255,255,0.022) 1px, transparent 1px);
  background-size: auto, auto, 24px 24px, 24px 24px;
}
.rms-root * { box-sizing: border-box; }
.rms-top {
  position: relative; flex: 0 0 56px; height: 56px;
  display: flex; align-items: center; gap: 12px; padding: 0 16px;
  background: linear-gradient(180deg, #0d1120, #090b14);
  border-bottom: 1px solid var(--rms-line);
}
.rms-top::after {
  content: ''; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px;
  background: linear-gradient(90deg, var(--rms-pink), var(--rms-yellow) 24%, var(--rms-green) 48%, var(--rms-cyan) 72%, var(--rms-purple));
  opacity: .9;
}
.rms-progress {
  flex: 0 0 27px; height: 27px; display: flex; align-items: center; gap: 10px;
  padding: 0 16px; background: #0b0e1c; border-bottom: 1px solid var(--rms-line-soft);
  font-size: 10.5px; color: var(--rms-ink-dim); letter-spacing: .2px;
}
.rms-progress-track {
  position: relative; flex: 1 1 auto; height: 6px; border-radius: 99px;
  background: #060811; border: 1px solid #1c2340; overflow: hidden;
}
.rms-progress-fill {
  height: 100%; width: 0; border-radius: 99px;
  background: linear-gradient(90deg, var(--rms-cyan), var(--rms-pink) 55%, var(--rms-yellow));
  box-shadow: 0 0 12px rgba(75,225,255,.5);
  transition: width .35s ease;
}
.rms-progress.indeterminate .rms-progress-fill { width: 34% !important; animation: rms-progress-slide 1.15s ease-in-out infinite; }
@keyframes rms-progress-slide { 0% { transform: translateX(-120%); } 100% { transform: translateX(390%); } }
.rms-progress-label { flex: none; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.rms-progress-spark { width: 7px; height: 7px; flex: none; background: var(--rms-yellow); box-shadow: 0 0 8px rgba(255,212,77,.8); animation: rms-pulse 1s ease-in-out infinite; }
.rms-logo { display: block; width: 34px; height: 34px; flex: none; object-fit: contain; filter: drop-shadow(0 0 8px rgba(255,212,77,.35)); }
.rms-title { font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 16px; font-weight: 700; letter-spacing: 1px; color: #f7f9ff; white-space: nowrap; }
.rms-title span { color: var(--rms-cyan); }
.rms-sub { font-size: 9px; letter-spacing: 2.5px; color: var(--rms-ink-faint); margin-left: 2px; white-space: nowrap; }
.rms-status { display: inline-flex; align-items: center; gap: 7px; height: 26px; padding: 0 10px; border: 1px solid var(--rms-line); border-radius: 999px; background: rgba(255,255,255,.025); font-size: 11px; color: var(--rms-ink-dim); }
.rms-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--rms-ink-faint); flex: none; }
.rms-status.ok .rms-dot { background: var(--rms-green); box-shadow: 0 0 8px rgba(86,243,154,.8); }
.rms-status.busy .rms-dot { background: var(--rms-yellow); box-shadow: 0 0 8px rgba(255,212,77,.8); animation: rms-pulse 1s ease-in-out infinite; }
.rms-status.busy { color: var(--rms-yellow); border-color: rgba(255,212,77,.45); }
.rms-spacer { flex: 1 1 auto; }
.rms-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 32px; padding: 0 13px;
  font-family: inherit; font-size: 12px; font-weight: 600; letter-spacing: .3px;
  color: var(--rms-ink); background: var(--rms-panel-2);
  border: 1px solid var(--rms-line); border-radius: 6px;
  box-shadow: 0 2px 0 rgba(0,0,0,.4); cursor: pointer;
  transition: background .12s ease, border-color .12s ease, transform .08s ease;
  white-space: nowrap;
}
.rms-btn:hover { background: #1d2340; border-color: #38406b; }
.rms-btn:active { transform: translateY(1px); }
.rms-btn:disabled { opacity: .45; cursor: not-allowed; transform: none; }
.rms-btn-cyan { color: #04141a; background: var(--rms-cyan); border-color: var(--rms-cyan); box-shadow: 0 3px 0 rgba(75,225,255,.28); }
.rms-btn-cyan:hover { background: #7beaff; border-color: #7beaff; }
.rms-btn-pink { color: #1a0410; background: var(--rms-pink); border-color: var(--rms-pink); box-shadow: 0 3px 0 rgba(255,90,168,.26); }
.rms-btn-pink:hover { background: #ff7bb9; border-color: #ff7bb9; }
.rms-btn-ghost { background: transparent; box-shadow: none; color: var(--rms-ink-dim); }
.rms-btn-danger { border-color: #ff6b7d; color: #ff8d9b; background: #1b0910; }
.rms-btn-danger:hover { border-color: #ff9aa6; }
.rms-btn-sm { height: 26px; padding: 0 9px; font-size: 11px; }
.rms-main { display: flex; flex: 1 1 auto; min-height: 0; min-width: 0; gap: 12px; padding: 12px 14px 14px; }
.rms-stage { display: flex; flex-direction: column; flex: 1 1 auto; min-width: 0; min-height: 0; gap: 9px; }
.rms-screen-wrap {
  position: relative; flex: 1 1 auto; min-height: 200px;
  display: flex; align-items: center; justify-content: center;
  border: 1px solid var(--rms-line); border-radius: 10px;
  background-color: #06070d;
  background-image:
    linear-gradient(45deg, rgba(255,255,255,.026) 25%, transparent 25%, transparent 75%, rgba(255,255,255,.026) 75%),
    linear-gradient(45deg, rgba(255,255,255,.026) 25%, transparent 25%, transparent 75%, rgba(255,255,255,.026) 75%);
  background-size: 28px 28px; background-position: 0 0, 14px 14px;
  overflow: hidden;
}
.rms-screen-wrap::before {
  content: ''; position: absolute; inset: 0; pointer-events: none;
  background: radial-gradient(ellipse at 50% 40%, transparent 45%, rgba(0,0,0,.42) 100%);
}
.rms-busy { position: absolute; inset: 0; z-index: 6; display: flex; align-items: center; justify-content: center; background: rgba(6,7,13,.58); backdrop-filter: blur(2px); }
.rms-busy-box { display: flex; flex-direction: column; align-items: center; gap: 9px; padding: 18px 26px; border: 1px solid var(--rms-line-strong); border-radius: 10px; background: rgba(12,15,29,.94); box-shadow: 0 16px 50px rgba(0,0,0,.5); }
.rms-busy-box b { font-size: 13px; letter-spacing: .5px; color: var(--rms-ink); }
.rms-busy-box span { font-size: 11px; color: var(--rms-ink-dim); font-variant-numeric: tabular-nums; }
.rms-spinner { width: 22px; height: 22px; border-radius: 50%; border: 3px solid rgba(53,224,255,.18); border-top-color: var(--rms-cyan); animation: rms-spin .8s linear infinite; }
@keyframes rms-spin { to { transform: rotate(360deg); } }
.rms-screen {
  position: relative; z-index: 1; background: #000; overflow: hidden;
  box-shadow: 0 0 0 1px rgba(75,225,255,.42), 0 0 32px rgba(75,225,255,.12), 0 22px 60px rgba(0,0,0,.65);
  display: flex; align-items: center; justify-content: center;
}
.rms-screen img, .rms-screen video { width: 100%; height: 100%; object-fit: contain; display: block; }
.rms-live-frame { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: transparent; display: block; }
.rms-live-error { position: absolute; z-index: 4; inset: 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 18px; text-align: center; color: var(--rms-pink); background: rgba(7,8,16,.92); border: 1px solid rgba(255,79,163,.55); border-radius: 8px; font-size: 12px; line-height: 1.5; }
.rms-live-error span { max-width: 520px; color: var(--rms-ink-dim); word-break: break-all; white-space: pre-wrap; }
.rms-busy-error { max-width: 280px; text-align: center; white-space: pre-wrap; word-break: break-all; line-height: 1.5; }
.rms-screen-tag.live { color: var(--rms-green); border-color: rgba(61,255,136,.42); }
.rms-video-mini { width: 100%; max-height: 180px; background: #000; border: 1px solid var(--rms-line); border-radius: 6px; }
.rms-safe {
  position: absolute; inset: 7%; pointer-events: none; z-index: 2;
  border: 1px dashed rgba(255,255,255,.12);
  background-image:
    linear-gradient(to right, transparent calc(33.33% - .5px), rgba(255,255,255,.05) calc(33.33% - .5px), rgba(255,255,255,.05) calc(33.33% + .5px), transparent calc(33.33% + .5px)),
    linear-gradient(to right, transparent calc(66.66% - .5px), rgba(255,255,255,.05) calc(66.66% - .5px), rgba(255,255,255,.05) calc(66.66% + .5px), transparent calc(66.66% + .5px)),
    linear-gradient(to bottom, transparent calc(33.33% - .5px), rgba(255,255,255,.05) calc(33.33% - .5px), rgba(255,255,255,.05) calc(33.33% + .5px), transparent calc(33.33% + .5px)),
    linear-gradient(to bottom, transparent calc(66.66% - .5px), rgba(255,255,255,.05) calc(66.66% - .5px), rgba(255,255,255,.05) calc(66.66% + .5px), transparent calc(66.66% + .5px));
}
.rms-screen-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; color: var(--rms-ink-faint); }
.rms-empty-logo { display: block; width: 76px; height: 76px; object-fit: contain; opacity: .95; filter: drop-shadow(0 0 18px rgba(255,212,77,.22)); }
.rms-empty-title { font-size: 16px; font-weight: 600; color: var(--rms-ink-dim); letter-spacing: .5px; }
.rms-empty-hint { font-size: 11px; color: var(--rms-ink-faint); }
.rms-screen-tag { position: absolute; z-index: 2; top: 8px; left: 8px; padding: 2px 8px; font-size: 10px; letter-spacing: 1px; color: var(--rms-cyan); border: 1px solid rgba(75,225,255,.4); background: rgba(6,7,13,.8); border-radius: 3px; }
.rms-screen-meta { position: absolute; z-index: 2; right: 8px; top: 8px; padding: 2px 8px; font-size: 10px; color: var(--rms-yellow); border: 1px solid rgba(255,212,77,.4); background: rgba(6,7,13,.8); border-radius: 3px; font-variant-numeric: tabular-nums; }
.rms-transport { flex: 0 0 auto; display: flex; align-items: center; gap: 10px; padding: 7px 10px; border: 1px solid var(--rms-line); border-radius: 8px; background: var(--rms-panel); }
.rms-range { flex: 1 1 auto; min-width: 80px; accent-color: var(--rms-cyan); height: 18px; }
.rms-num { width: 66px; height: 26px; padding: 0 6px; font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 12px; color: var(--rms-ink); background: #070810; border: 1px solid var(--rms-line); border-radius: 5px; outline: none; text-align: right; }
.rms-num:focus { border-color: var(--rms-cyan); }
.rms-transport-label { font-size: 10px; color: var(--rms-ink-faint); white-space: nowrap; }
.rms-transport-value { font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 11px; color: var(--rms-ink-dim); white-space: nowrap; font-variant-numeric: tabular-nums; }
.rms-quick { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rms-fps-presets { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: -2px 0 8px; }
.rms-quick-stacked { flex-direction: column; align-items: stretch; gap: 6px; width: 100%; }
.rms-quick-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rms-quick-label { font-size: 10px; letter-spacing: .12em; color: var(--rms-ink-faint); margin-left: 4px; }
.rms-quick-label:first-child { margin-left: 0; }
.rms-quick-divider { width: 1px; height: 18px; background: var(--rms-line); margin: 0 3px; }
.rms-chip {
  font-family: inherit; font-size: 11px; font-weight: 600; letter-spacing: .2px;
  height: 28px; padding: 0 11px; cursor: pointer; color: var(--rms-ink-dim);
  background: var(--rms-panel); border: 1px solid var(--rms-line); border-radius: 6px;
  transition: all .12s ease;
}
.rms-chip:hover { color: var(--rms-ink); border-color: var(--rms-chip-color, #38406b); }
.rms-audio { font: 500 11px/1 var(--rms-mono, monospace); color: var(--rms-cyan, #4be1ff); border: 1px solid #2a3352; border-radius: 999px; padding: 5px 10px; white-space: nowrap; }
.rms-chip-active { color: #061018; background: var(--rms-chip-color, var(--rms-cyan)); border-color: var(--rms-chip-color, var(--rms-cyan)); }
.rms-chip-active:hover { color: #061018; }
.rms-chip small { opacity: .62; font-weight: 500; margin-left: 5px; font-size: 10px; }
.rms-quick-more { align-self: flex-start; }
.rms-prompt-groups { display: flex; flex-direction: column; gap: 10px; padding: 10px; border: 1px solid var(--rms-line-soft); border-radius: 8px; background: #070810; }
.rms-prompt-group { display: flex; flex-direction: column; gap: 6px; }
.rms-prompt-group-title { font-size: 10px; font-weight: 700; letter-spacing: .12em; }
.rms-prompt-list { display: flex; flex-direction: column; gap: 6px; }
.rms-prompt-item { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; width: 100%; padding: 8px 9px; border: 1px solid var(--rms-line); border-radius: 7px; background: #0a0d19; color: var(--rms-ink); font-family: inherit; text-align: left; cursor: pointer; }
.rms-prompt-item:hover { border-color: var(--rms-cyan); }
.rms-prompt-item.active { border-color: var(--rms-cyan); background: rgba(75,225,255,.08); }
.rms-prompt-item b { font-size: 12px; font-weight: 600; }
.rms-prompt-item span { font-size: 10px; color: var(--rms-ink-faint); }
.rms-doc-body { width: 100%; min-height: 260px; padding: 9px 10px; resize: vertical; font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 11px; line-height: 1.65; color: var(--rms-ink-dim); background: #070810; border: 1px solid var(--rms-line); border-radius: 7px; outline: none; white-space: pre-wrap; }
.rms-doc-source { margin-left: 8px; padding: 1px 6px; border: 1px solid var(--rms-line); border-radius: 999px; font-size: 9px; font-weight: 500; color: var(--rms-ink-faint); vertical-align: middle; }
.rms-side { flex: 0 0 372px; width: 372px; min-height: 0; display: flex; flex-direction: column; border: 1px solid var(--rms-line); border-radius: 10px; background: linear-gradient(180deg, var(--rms-panel), #0c0f1d); overflow: hidden; }
.rms-tabs { flex: 0 0 auto; display: flex; gap: 2px; padding: 6px; border-bottom: 1px solid var(--rms-line-soft); background: rgba(0,0,0,.18); }
.rms-tab { flex: 1 1 0; height: 30px; border: 0; border-radius: 5px; background: transparent; color: var(--rms-ink-faint); font-family: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
.rms-tab:hover { color: var(--rms-ink); background: rgba(255,255,255,.04); }
.rms-tab-active { color: var(--rms-ink); background: rgba(75,225,255,.12); box-shadow: inset 0 0 0 1px rgba(75,225,255,.25); }
.rms-pane { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 12px; display: flex; flex-direction: column; gap: 11px; }
.rms-pane::-webkit-scrollbar, .rms-log::-webkit-scrollbar { width: 8px; }
.rms-pane::-webkit-scrollbar-thumb, .rms-log::-webkit-scrollbar-thumb { background: #2c3457; border-radius: 4px; }
.rms-sec { display: flex; flex-direction: column; gap: 8px; }
.rms-sec-grow { flex: 1 1 auto; min-height: 0; }
.rms-sec-title { display: flex; align-items: center; gap: 7px; font-size: 11px; font-weight: 700; letter-spacing: 1px; color: var(--rms-ink-dim); }
.rms-sec-title::before { content: ''; width: 3px; height: 12px; background: var(--rms-cyan); border-radius: 2px; }
.rms-sec-title.pink::before { background: var(--rms-pink); }
.rms-sec-title.green::before { background: var(--rms-green); }
.rms-sec-title.yellow::before { background: var(--rms-yellow); }
.rms-textarea { width: 100%; min-height: 104px; padding: 9px 10px; resize: vertical; font-family: inherit; font-size: 12px; line-height: 1.65; color: var(--rms-ink); background: #070810; border: 1px solid var(--rms-line); border-radius: 7px; outline: none; }
.rms-textarea:focus { border-color: var(--rms-pink); box-shadow: 0 0 0 3px rgba(255,90,168,.09); }
.rms-input { width: 100%; height: 30px; padding: 0 9px; font-family: inherit; font-size: 12px; color: var(--rms-ink); background: #070810; border: 1px solid var(--rms-line); border-radius: 6px; outline: none; }
.rms-input:focus { border-color: var(--rms-cyan); }
.rms-fields { display: flex; gap: 8px; align-items: flex-end; }
.rms-field { display: flex; flex-direction: column; gap: 5px; flex: 1 1 0; min-width: 0; }
.rms-label { font-size: 10px; color: var(--rms-ink-faint); letter-spacing: .3px; }
.rms-hint { font-size: 10.5px; line-height: 1.55; color: var(--rms-ink-faint); }
.rms-check { display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 11px; color: var(--rms-ink-dim); cursor: pointer; }
.rms-check input { accent-color: var(--rms-cyan); width: 14px; height: 14px; margin: 0; flex: none; }
.rms-note { font-size: 11px; line-height: 1.55; color: var(--rms-ink-dim); background: rgba(75,225,255,.06); border: 1px solid rgba(75,225,255,.16); border-radius: 6px; padding: 7px 9px; }
.rms-preset-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.rms-preset { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; padding: 8px 9px; border: 1px solid var(--rms-line); border-radius: 7px; background: #0a0d19; cursor: pointer; font-family: inherit; color: var(--rms-ink); text-align: left; }
.rms-preset:hover { border-color: var(--rms-chip-color, var(--rms-cyan)); }
.rms-preset-active { background: color-mix(in srgb, var(--rms-chip-color, var(--rms-cyan)) 16%, #0a0d19); border-color: var(--rms-chip-color, var(--rms-cyan)); }
.rms-preset b { font-size: 12px; font-weight: 600; }
.rms-preset span { font-size: 10px; color: var(--rms-ink-faint); font-variant-numeric: tabular-nums; }
.rms-stat-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.rms-stat-card { padding: 8px 9px; border: 1px solid var(--rms-line); border-radius: 7px; background: #0a0d19; display: flex; flex-direction: column; gap: 2px; }
.rms-stat-card span { font-size: 10px; color: var(--rms-ink-faint); }
.rms-stat-card b { font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 13px; color: var(--rms-yellow); font-weight: 600; }
.rms-log-tools { display: flex; gap: 5px; flex-wrap: wrap; }
.rms-log { flex: 1 1 auto; min-height: 120px; max-height: none; overflow: auto; display: flex; flex-direction: column; gap: 5px; padding: 8px; border: 1px solid var(--rms-line-soft); border-radius: 7px; background: #070810; }
.rms-log-line { font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 10.5px; line-height: 1.5; color: var(--rms-ink-dim); overflow-wrap: anywhere; }
.rms-log-time { color: #4d577c; margin-right: 6px; font-variant-numeric: tabular-nums; }
.rms-log-line.ok { color: #a9f5c9; }
.rms-log-line.err { color: #ffb3c9; }
.rms-log-empty { margin: auto; text-align: center; display: flex; flex-direction: column; gap: 6px; font-size: 11px; color: var(--rms-ink-faint); padding: 20px 10px; }
.rms-log-empty b { color: var(--rms-ink-dim); font-size: 12px; font-weight: 600; }
.rms-tip { display: flex; flex-direction: column; gap: 6px; }
.rms-tip-line { font-size: 11.5px; line-height: 1.55; color: var(--rms-ink-dim); display: flex; gap: 7px; }
.rms-tip-line b { color: var(--rms-cyan); font-weight: 600; flex: none; }
.rms-error { font-size: 11px; line-height: 1.55; color: #ffbed2; background: rgba(255,90,168,.1); border: 1px solid rgba(255,90,168,.35); border-radius: 6px; padding: 7px 9px; overflow-wrap: anywhere; }
.rms-path { font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 10px; line-height: 1.45; color: var(--rms-ink-faint); overflow-wrap: anywhere; }
.rms-divider { height: 1px; background: var(--rms-line-soft); margin: 1px 0; }
.rms-history { display: flex; flex-direction: column; gap: 4px; }
.rms-history-item { font-size: 10.5px; color: var(--rms-ink-dim); padding: 5px 7px; background: rgba(255,255,255,.025); border-left: 2px solid var(--rms-purple); border-radius: 3px; overflow-wrap: anywhere; }
.rms-link { color: var(--rms-cyan); text-decoration: none; }
.rms-link:hover { text-decoration: underline; }
.rms-badge-mini { font-size: 9px; letter-spacing: 1px; color: var(--rms-ink-faint); border: 1px solid var(--rms-line); border-radius: 3px; padding: 1px 5px; }
.rms-phase { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 9px; border: 1px solid color-mix(in srgb, var(--rms-phase-color, #646d92) 45%, transparent); border-radius: 999px; background: color-mix(in srgb, var(--rms-phase-color, #646d92) 12%, transparent); color: var(--rms-phase-color, #646d92); font-size: 10px; letter-spacing: .5px; white-space: nowrap; }
.rms-phase i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
.rms-changes { display: flex; flex-direction: column; gap: 7px; }
.rms-change { display: flex; flex-direction: column; gap: 5px; padding: 8px; border: 1px solid var(--rms-line); border-radius: 7px; background: #0a0d19; }
.rms-change-head { display: flex; align-items: center; gap: 7px; font-size: 11px; color: var(--rms-ink-dim); }
.rms-change-head b { color: var(--rms-yellow); font-weight: 600; font-variant-numeric: tabular-nums; }
.rms-change-head .rms-spacer { flex: 1 1 auto; }
.rms-change-file { font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 10px; color: var(--rms-ink-faint); display: flex; gap: 7px; overflow-wrap: anywhere; }
.rms-change-file em { font-style: normal; color: var(--rms-green); flex: none; }
.rms-change-file em.del { color: #ff9dbd; }
.rms-diff { margin: 3px 0 0; padding: 6px 7px; max-height: 120px; overflow: auto; background: #05060c; border-left: 2px solid var(--rms-purple); color: var(--rms-ink-faint); font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 9.5px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.rms-empty-actions { display: flex; gap: 7px; flex-wrap: wrap; justify-content: center; }
.rms-modal-mask { position: absolute; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center; background: rgba(3,4,10,.68); backdrop-filter: blur(3px); }
.rms-modal { width: min(420px, calc(100% - 40px)); border: 1px solid var(--rms-line-strong); border-radius: 10px; background: #0e1120; box-shadow: 0 24px 80px rgba(0,0,0,.7); padding: 18px; display: flex; flex-direction: column; gap: 12px; }
.rms-modal h3 { margin: 0; font-size: 15px; letter-spacing: .5px; color: var(--rms-ink); }
.rms-modal p { margin: 0; font-size: 11.5px; line-height: 1.7; color: var(--rms-ink-dim); }
.rms-modal-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.rms-modal-meta div { padding: 7px 8px; border: 1px solid var(--rms-line); border-radius: 6px; background: #0a0d19; font-size: 10px; color: var(--rms-ink-faint); }
.rms-modal-meta b { display: block; margin-top: 2px; font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 12px; color: var(--rms-yellow); }
.rms-modal-actions { display: flex; justify-content: flex-end; gap: 8px; }
.rms-select { height: 26px; max-width: 210px; padding: 0 7px; font-family: inherit; font-size: 10.5px; color: var(--rms-ink-dim); background: #070810; border: 1px solid var(--rms-line); border-radius: 5px; outline: none; }
.rms-select:focus { border-color: var(--rms-cyan); }
.rms-shortcuts { flex: 0 0 auto; padding: 3px 2px 0; font-size: 10px; color: var(--rms-ink-faint); text-align: right; }
.rms-recent { display: flex; flex-direction: column; gap: 4px; }
.rms-recent-item { width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; padding: 4px 7px; border: 1px solid var(--rms-line-soft); border-radius: 4px; background: rgba(255,255,255,.02); color: var(--rms-ink-dim); font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 9.5px; cursor: pointer; }
.rms-recent-item:hover { border-color: var(--rms-cyan); color: var(--rms-ink); }
.rms-queue-item { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border: 1px solid var(--rms-line); border-radius: 6px; background: #0a0d19; font-size: 10.5px; color: var(--rms-ink-dim); }
.rms-queue-item b { font-size: 11px; color: var(--rms-ink); font-weight: 600; }
.rms-queue-item span { flex: 1 1 auto; color: var(--rms-ink-faint); }
.rms-queue-item.running { border-color: rgba(75,225,255,.35); background: rgba(75,225,255,.06); }
.rms-diag { display: flex; flex-direction: column; gap: 4px; padding: 7px 8px; border: 1px solid var(--rms-line-soft); border-radius: 6px; background: #070810; font-size: 10.5px; line-height: 1.5; color: var(--rms-ink-faint); overflow-wrap: anywhere; }
.rms-diag b { color: var(--rms-ink-dim); }
.rms-dir-modal { width: min(620px, calc(100% - 36px)); max-height: min(620px, calc(100vh - 60px)); }
.rms-dir-path { padding: 7px 9px; border: 1px solid var(--rms-line); border-radius: 6px; background: #070810; font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 11px; color: var(--rms-yellow); overflow-wrap: anywhere; }
.rms-dir-list { min-height: 180px; max-height: 340px; overflow: auto; display: flex; flex-direction: column; gap: 4px; padding: 5px; border: 1px solid var(--rms-line-soft); border-radius: 7px; background: #070810; }
.rms-dir-item { text-align: left; padding: 7px 8px; border: 0; border-radius: 5px; background: transparent; color: var(--rms-ink-dim); font-family: inherit; font-size: 12px; cursor: pointer; }
.rms-dir-item:hover { background: rgba(75,225,255,.08); color: var(--rms-ink); }
.rms-dir-empty { padding: 26px 12px; text-align: center; font-size: 11px; color: var(--rms-ink-faint); }
.rms-template-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.rms-template-card { display: flex; flex-direction: column; gap: 3px; padding: 9px; border: 1px solid var(--rms-line); border-radius: 7px; background: #0a0d19; color: var(--rms-ink); text-align: left; cursor: pointer; font-family: inherit; }
.rms-template-card:hover, .rms-template-card.active { border-color: var(--rms-cyan); background: rgba(75,225,255,.07); }
.rms-template-card b { font-size: 12px; font-weight: 600; }
.rms-template-card span { font-size: 10px; line-height: 1.45; color: var(--rms-ink-faint); }
.rms-template-card em { font-style: normal; font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 9px; color: var(--rms-yellow); }
.rms-asset-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.rms-asset-card { display: flex; flex-direction: column; gap: 4px; padding: 7px; border: 1px solid var(--rms-line); border-radius: 7px; background: #0a0d19; min-width: 0; }
.rms-asset-card img, .rms-asset-card video { width: 100%; height: 76px; object-fit: cover; border-radius: 4px; background: #05060c; }
.rms-asset-file { height: 76px; display: flex; align-items: center; justify-content: center; border-radius: 4px; background: #05060c; color: var(--rms-ink-faint); font-size: 10px; letter-spacing: 1px; }
.rms-asset-card b { font-size: 10px; font-weight: 500; color: var(--rms-ink-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rms-asset-card span { font-size: 9px; color: var(--rms-ink-faint); }
.rms-asset-actions { display: flex; gap: 4px; }
.rms-asset-actions .rms-btn { flex: 1 1 0; padding: 0 5px; height: 22px; font-size: 9px; }
.rms-scene-list { display: flex; flex-direction: column; gap: 5px; }
.rms-scene { display: flex; flex-direction: column; gap: 2px; text-align: left; padding: 7px 8px; border: 1px solid var(--rms-line-soft); border-left: 2px solid var(--rms-purple); border-radius: 5px; background: #070810; color: var(--rms-ink-dim); font-family: inherit; cursor: pointer; }
.rms-scene:hover, .rms-scene.active { border-color: var(--rms-cyan); color: var(--rms-ink); background: rgba(75,225,255,.05); }
.rms-scene b { font-size: 11px; font-weight: 600; }
.rms-scene span { font-size: 9.5px; color: var(--rms-ink-faint); }
.rms-timeline { display: flex; flex-direction: column; gap: 4px; }
.rms-timeline-ruler { display: flex; justify-content: space-between; font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 9px; color: var(--rms-ink-faint); }
.rms-timeline-track { position: relative; height: 28px; border: 1px solid var(--rms-line); border-radius: 5px; background: #070810; overflow: hidden; }
.rms-timeline-block { position: absolute; top: 3px; bottom: 3px; min-width: 3px; border: 1px solid var(--rms-purple); border-radius: 3px; background: rgba(157,107,255,.22); color: var(--rms-ink); font-family: inherit; font-size: 8px; text-align: left; padding: 1px 3px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; cursor: pointer; }
.rms-timeline-block:hover { background: rgba(157,107,255,.4); }
.rms-history-list { display: flex; flex-direction: column; gap: 4px; max-height: 180px; overflow: auto; }
.rms-history-row { display: flex; align-items: center; gap: 6px; padding: 5px 7px; border: 1px solid var(--rms-line-soft); border-radius: 5px; background: #070810; font-size: 10px; color: var(--rms-ink-faint); }
.rms-history-row b { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; color: var(--rms-ink-dim); }
.rms-diff-large { max-height: 420px; }

/* ── Host integration ─────────────────────────────────────── */
/* Tab label: mascot image + text (see decorateViewTab). */
.rms-tab-mascot span { display: inline-flex; align-items: center; gap: 5px; }
.rms-tab-mascot img { width: 16px; height: 16px; object-fit: contain; flex: none; }
/* While the panel is mounted in a conversation column, the composer seat is
   removed from the layout so the panel owns the whole column. The root keeps
   the host's data-conversation-composer-overlay marker, which is what hides
   the width handles and gives the view area a definite height. */
[data-conversation-scroll]:has(.rms-root) > [data-composer-seat] { display: none !important; }
@keyframes rms-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
`;

    const fmtBytes = (bytes) => {
      if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return '—';
      if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
      if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';
      return bytes + ' B';
    };
    const pad2 = (n) => String(Math.max(0, Math.floor(n))).padStart(2, '0');
    const clock = (seconds) => `${pad2(seconds / 60)}:${pad2(seconds % 60)}`;
    const joinPath = (base, name) => {
      const trimmed = String(base || '').replace(/[\\/]+$/u, '');
      const sep = trimmed.includes('\\') ? '\\' : '/';
      return trimmed === '' ? name : trimmed + sep + name;
    };

    async function postJson(path, payload, options = {}) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 30000);
      try {
        const res = await fetch(API + path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        let body = null;
        try { body = await res.json(); } catch {}
        if (!res.ok || body === null || body.ok !== true) {
          throw new Error((body && body.error) || t('请求失败（{status}）', { status: res.status }));
        }
        return body;
      } catch (error) {
        if (error && error.name === 'AbortError') throw new Error('请求超时，请稍后重试');
        throw error;
      } finally {
        clearTimeout(timer);
      }
    }

    function WorkbenchPanel(props) {
      // Re-render when the DSH language changes (zh / en).
      const runtime = getLocaleRuntime();
      const subscribeLocale = React.useCallback((listener) => (runtime ? runtime.subscribe(listener) : () => {}), [runtime]);
      const readLocale = React.useCallback(() => (runtime ? String(runtime.getLocale().active || '') : ''), [runtime]);
      React.useSyncExternalStore(subscribeLocale, readLocale, readLocale);
      const sessionId = typeof props?.sessionId === 'string' ? props.sessionId : '';
      const rootRef = useRef(null);
      const screenRef = useRef(null);
      const iframeRef = useRef(null);
      const logRef = useRef(null);
      const promptRef = useRef(null);
      const fileInputRef = useRef(null);
      const mounted = useRef(true);
      const frameRef = useRef(30);
      const liveInfoRef = useRef(null);

      const projectKey = `rms.projectDir:${sessionId}`;
      // One queue per conversation: jobs carry a projectDir that belongs to
      // this session's project lock on the host side.
      const queueKey = `rms.renderQueue:${sessionId}`;
      const [studio, setStudio] = useState(null);
      const [meta, setMeta] = useState(null);
      const [tab, setTab] = useState('tune');
      const [live, setLive] = useState({ ready: false, frame: 0, playing: false, info: null, error: null });
      const [projectDir, setProjectDir] = useState(() => {
        try { return localStorage.getItem(projectKey) || ''; } catch { return ''; }
      });
      const [projectDraft, setProjectDraft] = useState(() => {
        try { return localStorage.getItem(projectKey) || ''; } catch { return ''; }
      });
      const [exportConfirm, setExportConfirm] = useState(false);
      const [compositionId, setCompositionId] = useState('HelloWorld');
      const [entryPoint, setEntryPoint] = useState('src/index.ts');
      const [frameIndex, setFrameIndex] = useState(30);
      const [canvas, setCanvas] = useState({ width: 1920, height: 1080 });
      const [prompt, setPrompt] = useState('');
      const [localLog, setLocalLog] = useState([]);
      const [notice, setNoticeState] = useState(null);
      const setNotice = React.useCallback((text) => setNoticeState(tHost(text)), []);
      const [agentPulseAt, setAgentPulseAt] = useState(0);
      const [elapsed, setElapsed] = useState(0);
      const [filter, setFilter] = useState('all');
      const [screenSize, setScreenSize] = useState({ width: 0, height: 0 });
      const [history, setHistory] = useState([]);
      const [quickOpen, setQuickOpen] = useState(false);
      const [promptDocs, setPromptDocs] = useState([]);
      const [docsLoading, setDocsLoading] = useState(false);
      const [docQuery, setDocQuery] = useState('');
      const [selectedDocId, setSelectedDocId] = useState('');
      const [promptImportMode, setPromptImportMode] = useState('save');
      const [recentProjects, setRecentProjects] = useState(() => {
        try {
          const raw = localStorage.getItem('rms.recentProjects');
          const parsed = raw ? JSON.parse(raw) : [];
          return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string' && item.trim() !== '').slice(0, 6) : [];
        } catch { return []; }
      });
      const [pickerOpen, setPickerOpen] = useState(false);
      const [pickerTarget, setPickerTarget] = useState('project');
      const [pickerPath, setPickerPath] = useState('');
      const [pickerParent, setPickerParent] = useState('');
      const [pickerDirs, setPickerDirs] = useState([]);
      const [pickerLoading, setPickerLoading] = useState(false);
      const [pickerError, setPickerError] = useState(null);
      const [renderQueue, setRenderQueue] = useState(() => {
        try {
          const raw = localStorage.getItem(queueKey);
          const parsed = raw ? JSON.parse(raw) : [];
          return Array.isArray(parsed)
            ? parsed.filter((job) => job && typeof job.id === 'string' && typeof job.projectDir === 'string' && typeof job.compositionId === 'string' && (job.kind === 'frame' || job.kind === 'video')).slice(-MAX_QUEUE)
            : [];
        } catch { return []; }
      });
      const [lastError, setLastError] = useState(null);
      const [templates, setTemplates] = useState([]);
      const [newProjectOpen, setNewProjectOpen] = useState(false);
      const [newProjectName, setNewProjectName] = useState('my-remotion-video');
      const [newProjectTemplate, setNewProjectTemplate] = useState('pulse-title');
      const [newProjectParent, setNewProjectParent] = useState('');
      const [creatingProject, setCreatingProject] = useState(false);
      // "Install dependencies after creating a project" — persisted per browser.
      const [autoInstall, setAutoInstall] = useState(() => {
        try { return localStorage.getItem('rms.autoInstall') !== '0'; } catch { return true; }
      });
      const toggleAutoInstall = (value) => {
        setAutoInstall(value);
        try { localStorage.setItem('rms.autoInstall', value ? '1' : '0'); } catch { /* storage may be unavailable */ }
      };
      const [assets, setAssets] = useState([]);
      const [assetsLoading, setAssetsLoading] = useState(false);
      const [assetUploading, setAssetUploading] = useState(false);
      const [outline, setOutline] = useState(null);
      const [outlineLoading, setOutlineLoading] = useState(false);
      const [sceneSelected, setSceneSelected] = useState(0);
      const [sceneDraft, setSceneDraft] = useState({ from: 0, durationInFrames: 30 });
      const [compositionDraft, setCompositionDraft] = useState({ width: 1920, height: 1080, fps: 30, durationInFrames: 150 });
      const [historyEntries, setHistoryEntries] = useState([]);
      const [historyLoading, setHistoryLoading] = useState(false);
      const [diffDetail, setDiffDetail] = useState(null);
      const queuePumpRef = useRef(false);
      const renderQueueRef = useRef([]);
      const assetInputRef = useRef(null);

      useEffect(() => () => { mounted.current = false; }, []);

      useEffect(() => {
        if (sessionId === '') return undefined;
        void refreshPromptDocs();
        return undefined;
      }, [sessionId]);

      useEffect(() => { void refreshTemplates(); }, [sessionId]);

      useEffect(() => {
        if (tab === 'assets') void refreshAssets();
      }, [tab, projectDir]);

      useEffect(() => {
        if (tab === 'scenes') void refreshOutline();
      }, [tab, projectDir, compositionId, entryPoint]);

      useEffect(() => {
        if (tab === 'review') void refreshHistory();
      }, [tab, projectDir, studio && studio.frame ? studio.frame.at : null, studio && studio.video ? studio.video.at : null]);

      const pushLog = (rawLine, kind = 'render') => {
        const line = tHost(rawLine);
        setLocalLog((prev) => [...prev.slice(-80), { time: new Date().toLocaleTimeString(), line, kind }]);
        if (kind === 'err') setLastError(String(line));
      };

      async function refreshPromptDocs() {
        if (sessionId === '') return;
        setDocsLoading(true);
        try {
          const res = await fetch(`${API}/prompts`, { headers: { accept: 'application/json' } });
          const body = await res.json();
          if (body && body.ok === true) {
            const docs = Array.isArray(body.docs) ? body.docs : [];
            setPromptDocs((prev) => {
              const serverNames = new Set(docs.map((doc) => doc.filename));
              const localDocs = prev.filter((doc) => doc.local === true && !serverNames.has(doc.filename));
              const merged = docs.concat(localDocs);
              if (merged.length > 0) setSelectedDocId((current) => current || merged[0].id);
              return merged;
            });
          }
        } catch { /* prompt library is optional */ }
        finally { setDocsLoading(false); }
      }

      async function refreshTemplates() {
        if (sessionId === '') return;
        try {
          const res = await fetch(`${API}/templates`, { headers: { accept: 'application/json' } });
          const body = await res.json();
          if (body && body.ok === true && Array.isArray(body.templates)) {
            setTemplates(body.templates);
            if (body.templates.length > 0) setNewProjectTemplate((current) => current || body.templates[0].id);
          }
        } catch { /* template center is optional */ }
      }

      async function refreshAssets() {
        if (sessionId === '' || projectDir === '') { setAssets([]); return; }
        setAssetsLoading(true);
        try {
          const query = new URLSearchParams({ sessionId, projectDir });
          const res = await fetch(`${API}/assets?${query.toString()}`, { headers: { accept: 'application/json' } });
          const body = await res.json();
          if (body && body.ok === true) setAssets(Array.isArray(body.assets) ? body.assets : []);
        } catch (error) { pushLog(t('读取素材失败：{message}', { message: tHost(String(error?.message ?? error)) }), 'err'); }
        finally { setAssetsLoading(false); }
      }

      async function refreshOutline() {
        if (sessionId === '' || projectDir === '') { setOutline(null); return; }
        setOutlineLoading(true);
        try {
          const query = new URLSearchParams({ sessionId, projectDir, compositionId, entryPoint });
          const res = await fetch(`${API}/outline?${query.toString()}`, { headers: { accept: 'application/json' } });
          const body = await res.json();
          const next = body && body.ok === true ? body.outline : null;
          setOutline(next);
          if (next && next.ok === true && next.composition) {
            setCompositionDraft({
              width: next.composition.width ?? 1920,
              height: next.composition.height ?? 1080,
              fps: next.composition.fps ?? 30,
              durationInFrames: next.composition.durationInFrames ?? 150,
            });
            if (Array.isArray(next.scenes) && next.scenes.length > 0) {
              setSceneSelected(0);
              setSceneDraft({ from: next.scenes[0].from ?? 0, durationInFrames: next.scenes[0].durationInFrames ?? 30 });
            }
          }
        } catch (error) { pushLog(t('读取场景失败：{message}', { message: tHost(String(error?.message ?? error)) }), 'err'); }
        finally { setOutlineLoading(false); }
      }

      async function refreshHistory() {
        if (sessionId === '' || projectDir === '') { setHistoryEntries([]); return; }
        setHistoryLoading(true);
        try {
          const query = new URLSearchParams({ sessionId });
          const res = await fetch(`${API}/history?${query.toString()}`, { headers: { accept: 'application/json' } });
          const body = await res.json();
          if (body && body.ok === true) setHistoryEntries(Array.isArray(body.entries) ? body.entries : []);
        } catch { /* history is best effort */ }
        finally { setHistoryLoading(false); }
      }

      async function createProjectFromTemplate() {
        if (creatingProject) return;
        const name = newProjectName.trim();
        if (name === '') { setNotice(t('请填写项目名称')); return; }
        let parent = newProjectParent.trim();
        if (parent === '') {
          const base = projectDir.trim();
          if (base === '') { setNotice(t('请选择项目父目录')); return; }
          parent = base.replace(/[\\/][^\\/]+$/u, '');
        }
        setCreatingProject(true);
        setNotice(null);
        try {
          const body = await postJson('/project/create', {
            sessionId, parentDir: parent, name, templateId: newProjectTemplate, autoInstall,
          }, { timeoutMs: 120000 });
          const next = body.projectDir || joinPath(parent, name);
          commitProject(next);
          setCompositionId(body.templateId || newProjectTemplate);
          setEntryPoint('src/index.ts');
          setNewProjectOpen(false);
          setTab('canvas');
          if (body.needsInstall && autoInstall) {
            setNotice(t('项目已创建：{path} · 正在安装依赖…', { path: next }));
          } else {
            const warnings = Array.isArray(body.warnings) ? body.warnings.map(tHost).join('; ') : '';
            setNotice(t('项目已创建：{path}{warnings}', { path: next, warnings: warnings === '' ? '' : ' · ' + warnings }));
          }
          refreshTemplates();
        } catch (error) {
          setNotice(t('创建项目失败：{message}', { message: tHost(String(error?.message ?? error)) }));
        } finally { setCreatingProject(false); }
      }

      function readFileAsDataUrl(file) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(reader.error || new Error(t('读取文件失败')));
          reader.readAsDataURL(file);
        });
      }

      async function uploadAssetFiles(fileList) {
        const files = Array.from(fileList || []);
        if (files.length === 0) return;
        if (projectDir === '') { setNotice(t('请先绑定项目目录')); return; }
        setAssetUploading(true);
        setNotice(null);
        try {
          for (const file of files) {
            const data = await readFileAsDataUrl(file);
            const body = await postJson('/assets/upload', { sessionId, projectDir, filename: file.name, data }, { timeoutMs: 120000 });
            if (body && Array.isArray(body.assets)) setAssets(body.assets);
          }
          setNotice(t('已上传 {count} 个素材', { count: files.length }));
        } catch (error) {
          setNotice(t('上传素材失败：{message}', { message: tHost(String(error?.message ?? error)) }));
        } finally { setAssetUploading(false); }
      }

      async function deleteAssetFile(path) {
        if (!window.confirm(t('确定删除素材「{path}」吗？', { path }))) return;
        try {
          const body = await postJson('/assets/delete', { sessionId, projectDir, path });
          if (body && Array.isArray(body.assets)) setAssets(body.assets);
          setNotice(t('素材已删除'));
        } catch (error) { setNotice(t('删除素材失败：{message}', { message: tHost(String(error?.message ?? error)) })); }
      }

      async function applySceneTiming() {
        if (outline === null || outline.ok !== true) { setNotice(t('请先打开场景页并等待解析完成')); return; }
        const from = Math.max(0, Math.round(Number(sceneDraft.from)));
        const durationInFrames = Math.max(1, Math.round(Number(sceneDraft.durationInFrames)));
        if (!Number.isFinite(from) || !Number.isFinite(durationInFrames)) { setNotice(t('时间参数不合法')); return; }
        try {
          await postJson('/sequence/update', { sessionId, projectDir, entryPoint, compositionId, index: sceneSelected, from, durationInFrames });
          setNotice(t('场景时间已更新'));
          setTimeout(() => refreshOutline(), 300);
        } catch (error) { setNotice(t('更新时间失败：{message}', { message: tHost(String(error?.message ?? error)) })); }
      }

      async function applyCompositionDraft() {
        if (sessionId === '' || projectDir === '') { setNotice(t('请先绑定项目目录')); return; }
        const values = { ...compositionDraft };
        for (const key of ['width', 'height', 'fps', 'durationInFrames']) {
          const n = Math.round(Number(values[key]));
          if (!Number.isFinite(n) || n <= 0) { setNotice(t('属性必须是正整数')); return; }
          values[key] = key === 'width' || key === 'height' ? Math.min(7680, Math.max(16, n)) : n;
        }
        try {
          await postJson('/composition/update', { sessionId, projectDir, entryPoint, compositionId, ...values });
          setNotice(t('Composition 属性已更新，预览将自动重建'));
          setTimeout(() => { loadMeta(); refreshOutline(); }, 400);
        } catch (error) { setNotice(t('更新属性失败：{message}', { message: tHost(String(error?.message ?? error)) })); }
      }

      // Size the studio to the conversation viewport. The root carries the
      // `data-conversation-composer-overlay` marker — the same contract the
      // official 上下文/trajectory view uses — so the host hides the width
      // handles and gives the view area a definite height; the CSS rule above
      // removes the composer seat while the panel is mounted, so the scroll
      // port's bottom edge is the panel's bottom edge. Nothing here writes to
      // host-owned DOM.
      useLayoutEffect(() => {
        const el = rootRef.current;
        if (!el) return undefined;
        const fit = () => {
          const top = el.getBoundingClientRect().top;
          // Read-only: prefer the scroll port's bottom edge, fall back to the
          // window when the host markup changes.
          const port = el.closest('[data-conversation-scroll]');
          const bottom = port ? port.getBoundingClientRect().bottom : window.innerHeight;
          el.style.height = Math.max(420, bottom - Math.max(0, top)) + 'px';
        };
        fit();
        const timer = setTimeout(fit, 180);
        window.addEventListener('resize', fit);
        return () => {
          clearTimeout(timer);
          window.removeEventListener('resize', fit);
        };
      }, []);

      useEffect(() => {
        const el = screenRef.current;
        if (!el) return undefined;
        const update = () => {
          const r = el.getBoundingClientRect();
          setScreenSize({ width: r.width, height: r.height });
        };
        update();
        const ro = new ResizeObserver(update);
        ro.observe(el);
        window.addEventListener('resize', update);
        return () => { ro.disconnect(); window.removeEventListener('resize', update); };
      }, []);

      useEffect(() => {
        if (sessionId === '') return undefined;
        let alive = true;
        let generation = 0;
        let controller = null;
        const tick = async () => {
          const request = ++generation;
          if (controller) controller.abort();
          controller = new AbortController();
          try {
            const query = new URLSearchParams({ sessionId, projectDir, compositionId, entryPoint });
            const res = await fetch(`${API}/state?${query.toString()}`, { headers: { accept: 'application/json' }, signal: controller.signal });
            const body = await res.json();
            if (alive && request === generation && body && body.ok === true) setStudio(body.state);
          } catch (error) {
            if (!error || error.name !== 'AbortError') {
              // Keep the last good state; the panel shows a connection pill.
            }
          }
        };
        tick();
        const timer = setInterval(() => { if (!document.hidden) tick(); }, 1200);
        const onVisibility = () => { if (!document.hidden) tick(); };
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
          alive = false;
          clearInterval(timer);
          document.removeEventListener('visibilitychange', onVisibility);
          if (controller) controller.abort();
        };
      }, [sessionId, projectDir, compositionId, entryPoint]);

      useEffect(() => {
        // Only hydrate an empty field from the server. Do not overwrite a path
        // the user is currently typing.
        if (projectDir.trim() === '' && studio && typeof studio.projectDir === 'string' && studio.projectDir !== '') {
          setProjectDir(studio.projectDir);
          setProjectDraft(studio.projectDir);
          persistRecentProject(studio.projectDir);
          try { localStorage.setItem(projectKey, studio.projectDir); } catch {}
        }
      }, [studio && studio.projectDir, projectDir, projectKey]);

      useEffect(() => {
        if (studio && typeof studio.compositionId === 'string' && studio.compositionId !== '') setCompositionId(studio.compositionId);
      }, [studio && studio.compositionId]);

      useEffect(() => {
        if (studio && typeof studio.entryPoint === 'string' && studio.entryPoint !== '') setEntryPoint(studio.entryPoint);
      }, [studio && studio.entryPoint]);

      useEffect(() => {
        if (studio && Number.isFinite(studio.frameIndex)) setFrameIndex(studio.frameIndex);
      }, [studio && studio.frameIndex]);

      useEffect(() => { frameRef.current = frameIndex; }, [frameIndex]);

      // Live preview iframe → panel: playback position, composition info,
      // and a ready signal. The iframe is same-origin, but postMessage keeps
      // the contract explicit and survives the iframe being re-created.
      useEffect(() => {
        const onMessage = (event) => {
          const iframe = iframeRef.current;
          if (!iframe || event.source !== iframe.contentWindow) return;
          // The sandboxed preview has an opaque origin ("null"). Accept only
          // that or our own origin; never messages from an unrelated frame.
          if (event.origin !== window.location.origin && event.origin !== 'null') return;
          const data = event.data || {};
          if (data.type !== 'rms-preview-state') return;
          if (data.error) {
            setLive((prev) => ({ ...prev, error: String(data.error) }));
            return;
          }
          const info = data.info || null;
          const infoChanged = info !== null && (liveInfoRef.current === null || liveInfoRef.current.width !== info.width || liveInfoRef.current.height !== info.height);
          if (info !== null) liveInfoRef.current = { width: info.width, height: info.height };
          const nextFrame = Number.isFinite(data.frame) ? Math.max(0, Math.round(data.frame)) : null;
          setLive((prev) => ({
            ready: data.ready === true ? true : prev.ready,
            frame: nextFrame === null ? prev.frame : nextFrame,
            playing: typeof data.playing === 'boolean' ? data.playing : prev.playing,
            info: info === null ? prev.info : info,
            error: null,
          }));
          if (infoChanged && Number.isFinite(info.width) && Number.isFinite(info.height)) {
            setCanvas((current) => (current.width === info.width && current.height === info.height ? current : { width: info.width, height: info.height }));
          }
          if (nextFrame !== null) setFrameIndex(nextFrame);
          if (data.ready === true) {
            const target = frameRef.current;
            try { iframe.contentWindow.postMessage({ type: 'rms-preview', action: 'seek', frame: target }, '*'); } catch {}
          }
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
      }, []);

      // Read composition metadata from the project's Root file.
      const loadMeta = async (signal) => {
        if (projectDir.trim() === '') return;
        try {
          const query = new URLSearchParams({ projectDir, entryPoint });
          const res = await fetch(`${API}/meta?${query.toString()}`, { headers: { accept: 'application/json' }, signal });
          const body = await res.json();
          if (body && body.ok === true) {
            setMeta(body.meta);
            if (body.meta && body.meta.ok === true) persistRecentProject(projectDir);
          }
        } catch (error) {
          if (!error || error.name !== 'AbortError') setMeta({ ok: false, error: t('读取工程信息失败') });
        }
      };

      useEffect(() => {
        const controller = new AbortController();
        const timer = setTimeout(() => loadMeta(controller.signal), 350);
        return () => { clearTimeout(timer); controller.abort(); };
      }, [projectDir, entryPoint]);

      const compositions = meta && meta.ok === true && Array.isArray(meta.compositions) ? meta.compositions : [];
      const composition = compositions.find((item) => item.id === compositionId) || compositions[0] || null;

      useEffect(() => {
        if (composition === null) return;
        if (composition.id !== compositionId && compositions.some((item) => item.id === compositionId) === false) {
          setCompositionId(composition.id);
        }
        if (Number.isFinite(composition.width) && Number.isFinite(composition.height)) {
          setCanvas({ width: composition.width, height: composition.height });
          liveInfoRef.current = { width: composition.width, height: composition.height };
        }
      }, [composition && composition.id, meta]);

      const busy = studio === null ? null : studio.busy;
      const agentStatus = studio === null ? 'idle' : (studio.agentStatus || 'idle');
      const frame = studio === null ? null : studio.frame;
      const video = studio === null ? null : studio.video;
      const hostError = studio === null ? null : studio.error;
      const phase = studio === null ? 'empty' : (studio.phase || 'empty');
      const phaseInfo = PHASES[phase] || PHASES.empty;
      const changes = studio !== null && Array.isArray(studio.changes) ? studio.changes : [];
      const approvedForExport = studio !== null && studio.approvedForExport === true;
      const noProject = projectDir.trim() === '';
      const projectLock = studio === null ? null : studio.lock;
      const projectLocked = projectLock !== null && projectLock !== undefined && projectLock.sessionId !== sessionId;

      useEffect(() => {
        if (busy === null) { setElapsed(0); return undefined; }
        const timer = setInterval(() => setElapsed((value) => value + 1), 1000);
        return () => clearInterval(timer);
      }, [busy]);

      const totalFrames = Math.max(1, (live.info && live.info.duration) || (composition && composition.durationInFrames) || 150);
      const maxFrame = totalFrames - 1;
      const fps = (live.info && live.info.fps) || (composition && composition.fps) || 30;
      const livePreview = studio === null ? null : studio.preview;
      const liveReady = livePreview !== null && livePreview.status === 'ready';
      // Dependency install job (npm install + optional browser warm-up), reported by the host.
      const deps = studio === null || studio.deps === undefined ? null : studio.deps;
      const depsReady = deps === null || deps.ready;
      const installing = deps !== null && deps.install.status === 'running';
      const installFailed = deps !== null && deps.install.status === 'failed';
      // Procedural score (scripts/make-audio.mjs) the host keeps in sync with src/score.json.
      const audio = studio === null || studio.audio === undefined ? null : studio.audio;
      const installDependencies = async () => {
        try {
          await postJson('/project/install', { sessionId, projectDir }, { timeoutMs: 30000 });
        } catch (error) {
          setNotice(t('依赖安装失败：{message}', { message: error && error.message ? error.message : String(error) }));
        }
      };
      const cancelInstall = async () => {
        try {
          await postJson('/project/install', { sessionId, cancel: true }, { timeoutMs: 15000 });
        } catch { /* the job may have finished already */ }
      };
      const previewUrl = `${API}/preview/page?sessionId=${encodeURIComponent(sessionId)}&compositionId=${encodeURIComponent(compositionId)}&v=${livePreview === null ? 0 : livePreview.version}`;

      const postLive = (payload) => {
        const iframe = iframeRef.current;
        if (!iframe || !iframe.contentWindow) return;
        try { iframe.contentWindow.postMessage(Object.assign({ type: 'rms-preview' }, payload), '*'); } catch {}
      };

      const seekTo = (value) => {
        const next = Math.max(0, Math.min(maxFrame, Math.round(Number(value) || 0)));
        setFrameIndex(next);
        if (liveReady) {
          postLive({ action: 'pause' });
          setLive((prev) => ({ ...prev, playing: false }));
          postLive({ action: 'seek', frame: next });
        }
      };

      const togglePlay = () => {
        if (!liveReady) return;
        const action = live.playing ? 'pause' : 'play';
        postLive({ action });
        setLive((prev) => ({ ...prev, playing: !prev.playing }));
      };

      // Any open dialog suspends the playback shortcuts and closes on Escape.
      const modalOpen = newProjectOpen || diffDetail !== null || pickerOpen || exportConfirm;
      useEffect(() => {
        if (!modalOpen) return undefined;
        const onEscape = (event) => {
          if (event.key !== 'Escape' || event.defaultPrevented) return;
          event.preventDefault();
          event.stopPropagation();
          if (exportConfirm) setExportConfirm(false);
          else if (pickerOpen) setPickerOpen(false);
          else if (diffDetail !== null) setDiffDetail(null);
          else setNewProjectOpen(false);
        };
        window.addEventListener('keydown', onEscape, true);
        return () => window.removeEventListener('keydown', onEscape, true);
      }, [modalOpen, exportConfirm, pickerOpen, diffDetail, newProjectOpen]);

      useEffect(() => {
        const onKeyDown = (event) => {
          if (event.defaultPrevented || event.isComposing) return;
          const target = event.target;
          // Only act when the key originates inside the studio panel; the
          // host's own buttons, menus and inputs keep their native keys.
          const root = rootRef.current;
          if (!(target instanceof Node) || !root || !root.contains(target)) return;
          // A dialog owns the keyboard while it is open.
          if (modalOpen) return;
          const tag = String(target?.tagName || '').toLowerCase();
          if (target?.isContentEditable || tag === 'input' || tag === 'textarea' || tag === 'select') return;
          // A focused control must still activate with Space / Enter.
          if (tag === 'button' && (event.key === ' ' || event.key === 'Enter')) return;
          if (event.ctrlKey || event.metaKey || event.altKey) return;
          if (event.key === ' ') {
            event.preventDefault();
            togglePlay();
          } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            seekTo(frameRef.current - 1);
          } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            seekTo(frameRef.current + 1);
          } else if (event.key === 'j' || event.key === 'J') {
            seekTo(frameRef.current - 10);
          } else if (event.key === 'k' || event.key === 'K') {
            togglePlay();
          } else if (event.key === 'l' || event.key === 'L') {
            seekTo(frameRef.current + 10);
          }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
      }, [liveReady, live.playing, maxFrame, modalOpen]);

      const rebuildPreview = async () => {
        if (sessionId === '') { setNotice(t('会话未就绪：请从对话中的“MilkyFrog”标签打开')); return; }
        try {
          await postJson('/preview/build', { sessionId, projectDir, entryPoint });
          pushLog(t('已请求重新编译实时预览'), 'render');
        } catch (error) {
          setNotice(String(error.message || error));
        }
      };

      const activeAspect = useMemo(() => {
        const ratio = canvas.width / Math.max(1, canvas.height);
        return ASPECTS.find((aspect) => Math.abs(aspect.ratio - ratio) < 0.002);
      }, [canvas.width, canvas.height]);

      const activeResolution = useMemo(() => {
        const shortEdge = Math.min(canvas.width, canvas.height);
        return RESOLUTIONS.find((resolution) => Math.abs(resolution.shortEdge - shortEdge) <= 1);
      }, [canvas.width, canvas.height]);

      const selectAspect = (aspect) => {
        const shortEdge = activeResolution ? activeResolution.shortEdge : 1080;
        setCanvas(dimensionsFor(aspect, shortEdge));
      };

      const selectResolution = (resolution) => {
        const aspect = activeAspect ?? ASPECTS[0];
        setCanvas(dimensionsFor(aspect, resolution.shortEdge));
      };

      const box = useMemo(() => {
        const availW = Math.max(120, screenSize.width - 48);
        const availH = Math.max(90, screenSize.height - 48);
        const ratio = canvas.width / Math.max(1, canvas.height);
        const scale = Math.min(availW / canvas.width, availH / canvas.height);
        return { width: Math.max(80, Math.round(canvas.width * scale)), height: Math.max(60, Math.round(canvas.height * scale)), ratio };
      }, [screenSize.width, screenSize.height, canvas.width, canvas.height]);

      const persistRecentProject = (value) => {
        const clean = String(value || '').trim();
        if (clean === '') return;
        setRecentProjects((prev) => {
          const next = [clean, ...prev.filter((item) => item !== clean)].slice(0, 6);
          try { localStorage.setItem('rms.recentProjects', JSON.stringify(next)); } catch {}
          return next;
        });
      };

      const rememberProject = (value) => {
        setProjectDir(value);
        try {
          if (value.trim() === '') localStorage.removeItem(projectKey);
          else localStorage.setItem(projectKey, value);
        } catch {}
      };

      const commitProject = (value) => {
        const clean = String(value || '').trim();
        setProjectDraft(clean);
        if (clean !== projectDir) {
          setRenderQueue([]);
          setStudio((prev) => (prev ? {
            ...prev,
            frame: null,
            video: null,
            preview: { ...prev.preview, status: 'idle', progress: 0, version: 0, dir: '', stamp: '', error: null },
          } : prev));
        }
        rememberProject(clean);
        if (clean !== '') persistRecentProject(clean);
      };

      const browseTo = async (path) => {
        setPickerLoading(true);
        setPickerError(null);
        try {
          const query = new URLSearchParams({ path: path || '' });
          const res = await fetch(`${API}/browse?${query.toString()}`, { headers: { accept: 'application/json' } });
          const body = await res.json();
          if (!body || body.ok !== true) throw new Error((body && body.error) || t('读取目录失败'));
          setPickerPath(body.path || '');
          setPickerParent(body.parent || '');
          setPickerDirs(Array.isArray(body.dirs) ? body.dirs : []);
        } catch (error) {
          setPickerError(String(error?.message ?? error));
        } finally {
          setPickerLoading(false);
        }
      };

      const openProjectPicker = (target = 'project') => {
        const kind = typeof target === 'string' ? target : 'project';
        setPickerTarget(kind);
        setPickerOpen(true);
        const start = kind === 'parent'
          ? (newProjectParent.trim() || projectDir.trim())
          : (projectDraft.trim() || projectDir.trim());
        void browseTo(start);
      };

      const chooseProject = (path) => {
        setPickerOpen(false);
        if (pickerTarget === 'parent') {
          setNewProjectParent(path);
          setNotice(t('已选择父目录：{path}', { path }));
          return;
        }
        commitProject(path);
        setNotice(t('已切换项目目录：{path}', { path }));
      };

      const openNewProjectModal = (templateId = 'pulse-title') => {
        const base = projectDir.trim();
        if (base !== '' && newProjectParent.trim() === '') {
          setNewProjectParent(base.replace(/[\\/][^\\/]+$/u, ''));
        }
        setNewProjectTemplate(templateId);
        setNewProjectOpen(true);
      };

      const startRenderRequest = async (job, quiet = false) => {
        setNotice(null);
        if (!quiet) pushLog(job.kind === 'video' ? t('开始导出成片') : t('开始渲染第 {frame} 帧', { frame: job.frameIndex }), 'render');
        try {
          await postJson('/render', {
            sessionId,
            kind: job.kind,
            projectDir: job.projectDir,
            compositionId: job.compositionId,
            frameIndex: job.frameIndex,
            entryPoint: job.entryPoint,
          });
          return true;
        } catch (error) {
          const message = String(error?.message ?? error);
          if (/^busy:/u.test(message)) return 'busy';
          if (!quiet) {
            setNotice(message);
            pushLog(t('渲染请求失败：{message}', { message: tHost(message) }), 'err');
          }
          return false;
        }
      };

      const startRender = async (kind) => {
        if (sessionId === '') { setNotice(t('会话未就绪：请从对话中的“MilkyFrog”标签打开')); return; }
        if (projectDir.trim() === '') { setNotice(t('请先选择项目目录')); return; }
        const job = {
          id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind,
          projectDir,
          compositionId,
          frameIndex,
          entryPoint,
          createdAt: Date.now(),
        };
        if (busy !== null) {
          setRenderQueue((prev) => [...prev, job].slice(-MAX_QUEUE));
          setNotice(t('渲染任务已加入队列，前一个任务完成后会自动开始'));
          pushLog(t('已加入渲染队列：{job}', { job: kind === 'video' ? t('导出成片') : t('第 {frame} 帧', { frame: frameIndex }) }), 'render');
          return;
        }
        const result = await startRenderRequest(job);
        if (result === 'busy') {
          setRenderQueue((prev) => [...prev, job].slice(-MAX_QUEUE));
          setNotice(t('渲染任务已加入队列，前一个任务完成后会自动开始'));
          pushLog(t('渲染忙，已自动加入队列'), 'render');
        }
      };

      const cancelQueuedRender = (id) => {
        setRenderQueue((prev) => prev.filter((job) => job.id !== id));
        setNotice(t('已取消排队任务'));
      };

      useEffect(() => { renderQueueRef.current = renderQueue; }, [renderQueue]);

      useEffect(() => {
        try {
          if (renderQueue.length === 0) localStorage.removeItem(queueKey);
          else localStorage.setItem(queueKey, JSON.stringify(renderQueue));
        } catch { /* localStorage may be unavailable */ }
      }, [renderQueue, queueKey]);

      useEffect(() => {
        if (sessionId === '') return undefined;
        const timer = setInterval(async () => {
          if (busy !== null || queuePumpRef.current) return;
          const job = renderQueueRef.current[0];
          if (!job) return;
          queuePumpRef.current = true;
          try {
            const result = await startRenderRequest(job, true);
            if (result === true) {
              setRenderQueue((prev) => prev.filter((item) => item.id !== job.id));
              pushLog(t('队列任务开始渲染：{job}', { job: job.kind === 'video' ? t('导出成片') : t('第 {frame} 帧', { frame: job.frameIndex }) }), 'render');
            } else if (result === false) {
              const attempts = Number(job.attempts || 0) + 1;
              if (attempts >= 3) {
                setRenderQueue((prev) => prev.filter((item) => item.id !== job.id));
                setNotice(t('队列任务多次失败，已移除：{job}', { job: job.kind === 'video' ? t('导出成片') : t('第 {frame} 帧', { frame: job.frameIndex }) }));
                pushLog(t('队列任务多次失败，已移除'), 'err');
              } else {
                setRenderQueue((prev) => prev.map((item) => (item.id === job.id ? { ...item, attempts } : item)));
              }
            }
          } finally {
            queuePumpRef.current = false;
          }
        }, 1500);
        return () => clearInterval(timer);
      }, [busy, sessionId]);

      const confirmExport = async () => {
        if (sessionId === '') { setNotice(t('会话未就绪：请从对话中的“MilkyFrog”标签打开')); return; }
        setNotice(null);
        try {
          await postJson('/approve', { sessionId });
          pushLog(t('已在审查页确认导出'), 'render');
          setExportConfirm(false);
          await startRender('video');
        } catch (error) {
          setNotice(String(error.message || error));
          pushLog(t('确认导出失败：{message}', { message: tHost(String(error.message || error)) }), 'err');
        }
      };

      const revertChange = async (changeId) => {
        if (sessionId === '') { setNotice(t('会话未就绪：请从对话中的“MilkyFrog”标签打开')); return; }
        if (!window.confirm(t('确定要回滚这次变更吗？当前文件会被覆盖。'))) return;
        setNotice(null);
        try {
          await postJson('/revert', { sessionId, changeId });
          pushLog(t('已回滚到所选变更之前'), 'render');
        } catch (error) {
          setNotice(String(error.message || error));
          pushLog(t('回滚失败：{message}', { message: tHost(String(error.message || error)) }), 'err');
        }
      };

      const sendFineTune = async (text) => {
        const value = (text === undefined ? prompt : text).trim();
        if (value === '') return;
        if (sessionId === '') { setNotice(t('会话未就绪：请从对话中的“MilkyFrog”标签打开')); return; }
        setNotice(null);
        try {
          await postJson('/followup', { sessionId, text: value });
          setAgentPulseAt(Date.now());
          pushLog(t('已发送给智能体：{text}', { text: value }), 'agent');
          setPrompt('');
          setHistory((prev) => [value, ...prev.filter((item) => item !== value)].slice(0, 4));
        } catch (error) {
          setNotice(String(error.message || error));
          pushLog(t('发送失败：{message}', { message: tHost(String(error.message || error)) }), 'err');
        }
      };

      const fillPrompt = (text) => {
        setPrompt((prev) => (prev.trim() === '' ? text : `${prev.trim()}\n${text}`));
        requestAnimationFrame(() => {
          const el = promptRef.current;
          if (!el) return;
          el.focus();
          const end = el.value.length;
          try { el.setSelectionRange(end, end); } catch {}
        });
      };

      const applyPromptDoc = (doc) => {
        if (!doc) return;
        fillPrompt(doc.content.trim());
        setTab('tune');
        setNotice(t('已把《{title}》填入微调输入框', { title: doc.title }));
      };

      const copyPromptDoc = async (doc) => {
        if (!doc) return;
        try {
          await navigator.clipboard.writeText(doc.content);
          setNotice(t('已复制《{title}》', { title: doc.title }));
        } catch {
          setNotice(t('复制失败：浏览器未授权剪贴板'));
        }
      };

      const importPromptFile = async (file, mode = 'save') => {
        if (!file) return;
        if (!/\.(md|txt)$/iu.test(file.name)) { setNotice(t('目前支持 .md / .txt 文本提示词')); return; }
        if (file.size > 512 * 1024) { setNotice(t('文件过大：最大 512 KB')); return; }
        try {
          const content = await file.text();
          if (content.trim() === '') { setNotice(t('文件内容为空')); return; }
          if (mode === 'save') {
            const body = await postJson('/prompts/import', { filename: file.name, content });
            await refreshPromptDocs();
            if (body && body.doc) setSelectedDocId(body.doc.id);
            setNotice(t('已保存到我的提示词库：《{title}》', { title: file.name.replace(/\.(md|txt)$/iu, '') }));
            return;
          }
          const id = `local:${file.name}`;
          const doc = {
            id,
            filename: file.name,
            title: file.name.replace(/\.(md|txt)$/iu, ''),
            content,
            local: true,
          };
          setPromptDocs((prev) => {
            const rest = prev.filter((item) => item.id !== id);
            return [...rest, doc].sort((a, b) => String(a.title).localeCompare(String(b.title), 'zh-CN'));
          });
          setSelectedDocId(id);
          setNotice(t('已临时载入本地文件《{title}》，刷新页面后失效', { title: doc.title }));
        } catch (error) {
          setNotice(t('导入提示词失败：{message}', { message: tHost(String(error?.message ?? error)) }));
        }
      };

      const deletePromptDoc = async (doc) => {
        if (!doc || doc.source !== 'user') { setNotice(t('内置预设不可删除')); return; }
        if (!window.confirm(t('确定删除《{title}》吗？', { title: doc.title }))) return;
        try {
          await postJson('/prompts/delete', { id: doc.id });
          setPromptDocs((prev) => prev.filter((item) => item.id !== doc.id));
          setSelectedDocId((current) => (current === doc.id ? '' : current));
          setNotice(t('已删除《{title}》', { title: doc.title }));
        } catch (error) {
          setNotice(t('删除提示词失败：{message}', { message: tHost(String(error?.message ?? error)) }));
        }
      };

      const applyCanvas = async () => {
        if (sessionId === '') { setNotice(t('会话未就绪：请从对话中的“MilkyFrog”标签打开')); return; }
        if (!Number.isInteger(canvas.width) || !Number.isInteger(canvas.height) || canvas.width < 16 || canvas.height < 16 || canvas.width > 7680 || canvas.height > 7680) {
          setNotice(t('画幅宽高需为 16~7680 之间的整数'));
          return;
        }
        if (projectDir.trim() === '') { setNotice(t('请先填写项目目录')); return; }
        const shape = activeAspect ? `${t(activeAspect.label)} ${activeAspect.note}` : t('自定义比例');
        const quality = activeResolution ? activeResolution.label : t('自定义分辨率');
        const text = t('请把视频画幅改成 {size}（{shape}，{quality}），并保证现有内容在这个画幅下构图合理。改完调用 remotion_render_frame 让我在面板里看到效果。', { size: `${canvas.width}×${canvas.height}`, shape, quality });
        setNotice(null);
        try {
          await postJson('/followup', { sessionId, text });
          setAgentPulseAt(Date.now());
          pushLog(t('画幅请求已发送：{size}', { size: `${canvas.width}×${canvas.height}` }), 'agent');
        } catch (error) {
          setNotice(String(error.message || error));
        }
      };

      useEffect(() => {
        const el = logRef.current;
        if (el) el.scrollTop = el.scrollHeight;
      }, [localLog.length, studio && studio.logs ? studio.logs.length : 0, tab]);

      const hostLogs = (studio && Array.isArray(studio.logs) ? studio.logs : []).map((entry) => {
        const line = String(entry.line || '');
        const kind = /微调|agent|智能体/i.test(line) ? 'agent' : /失败|错误|Error|error/i.test(line) ? 'err' : 'render';
        return { time: entry.time, line: tHost(line), kind, host: true };
      });
      const allLogs = hostLogs.concat(localLog);
      const visibleLogs = filter === 'all' ? allLogs : allLogs.filter((entry) => entry.kind === filter);

      const statusText = sessionId === ''
        ? t('未连接会话')
        : noProject
          ? t('未绑定项目')
          : busy === 'video'
            ? t('正在导出成片 {clock}', { clock: clock(elapsed) })
            : busy === 'frame'
              ? t('正在渲染单帧 {clock}', { clock: clock(elapsed) })
              : projectLocked || (livePreview !== null && livePreview.status === 'locked')
                ? t('项目被另一个对话占用')
                : installing
                  ? t('正在安装依赖 {clock}', { clock: clock(Math.floor((Date.now() - (deps.install.startedAt || Date.now())) / 1000)) })
                  : livePreview !== null && livePreview.status === 'building'
                    ? t('编译预览 {progress}%', { progress: livePreview.progress })
                    : livePreview !== null && livePreview.status === 'error'
                      ? installFailed ? t('依赖安装失败') : t('预览编译失败')
                      : renderQueue.length > 0
                        ? t('已连接 · {count} 个任务排队', { count: renderQueue.length })
                        : liveReady
                          ? t('已连接 · 实时预览')
                          : t('已连接 · 准备中');

      const agentWorking = agentStatus === 'running';
      const requestedAt = Math.max(studio === null ? 0 : Number(studio.agentRequestAt || 0), agentPulseAt);
      const justRequested = requestedAt > 0 && Date.now() - requestedAt < 5000;
      const workbenchAgentWorking = agentWorking && (requestedAt > 0 || (studio !== null && studio.agentRequestText !== ''));
      const previewBuilding = livePreview !== null && livePreview.status === 'building';
      const progressVisible = busy !== null || workbenchAgentWorking || justRequested || previewBuilding || installing;
      const progressIndeterminate = busy !== null || workbenchAgentWorking || justRequested || installing;
      const progressPercent = previewBuilding && !progressIndeterminate
        ? Math.max(0, Math.min(100, Number(livePreview.progress) || 0))
        : 34;
      const progressLabel = busy === 'video'
        ? t('正在导出成片 {clock}', { clock: clock(elapsed) })
        : busy === 'frame'
          ? t('正在渲染单帧 {clock}', { clock: clock(elapsed) })
          : installing
            ? t('正在安装依赖 {clock}', { clock: clock(Math.floor((Date.now() - (deps.install.startedAt || Date.now())) / 1000)) })
            : workbenchAgentWorking || justRequested
              ? t('智能体正在处理：{text}', { text: studio && studio.agentRequestText ? studio.agentRequestText : t('修改视频') })
            : previewBuilding
              ? t('正在重建实时预览 {progress}%', { progress: livePreview.progress })
              : '';

      const filteredDocs = promptDocs.filter((doc) => {
        const query = docQuery.trim().toLowerCase();
        if (query === '') return true;
        return String(doc.title).toLowerCase().includes(query) || String(doc.content).toLowerCase().includes(query);
      });
      const selectedDoc = promptDocs.find((doc) => doc.id === selectedDocId) ?? promptDocs[0];

      const num = (key) => ({
        type: 'number',
        min: 16,
        max: 7680,
        step: 1,
        value: canvas[key],
        className: 'rms-input',
        onChange: (e) => {
          const next = Math.round(Number(e.target.value) || 0);
          setCanvas((c) => ({ ...c, [key]: Math.max(16, Math.min(7680, next)) }));
        },
      });

      const previewBody = noProject
        ? h('div', { className: 'rms-screen-empty' },
            h('img', { className: 'rms-empty-logo', src: MASCOT_DATA_URI, alt: '' }),
            h('div', { className: 'rms-empty-title' }, t('还没有绑定项目')),
            h('div', { className: 'rms-empty-hint' }, t('每个对话只使用自己的项目。填写右侧「画幅」页签中的项目目录；还没有项目时，可以直接让智能体创建一个 Remotion 工程。')),
            h('div', { className: 'rms-empty-actions' },
              h('button', { className: 'rms-btn rms-btn-sm rms-btn-cyan', onClick: () => openProjectPicker('project') }, t('选择项目目录')),
              h('button', { className: 'rms-btn rms-btn-sm', onClick: () => setTab('canvas') }, t('手动填写')),
            ),
          )
        : liveReady
          ? h(React.Fragment, null,
              h('iframe', {
                ref: iframeRef,
                key: livePreview.version,
                className: 'rms-live-frame',
                src: previewUrl,
                title: t('实时预览'),
                sandbox: 'allow-scripts',
                allow: 'autoplay',
              }),
              live.error ? h('div', { className: 'rms-live-error' }, h('b', null, t('预览运行异常')), h('span', null, tHost(String(live.error))), h('button', { className: 'rms-btn rms-btn-sm', onClick: rebuildPreview }, t('重新编译'))) : null,
            )
          : h('div', { className: 'rms-screen-empty' },
              h('img', { className: 'rms-empty-logo', src: MASCOT_DATA_URI, alt: '' }),
              h('div', { className: 'rms-empty-title' }, projectLocked || (livePreview !== null && livePreview.status === 'locked') ? t('项目正在被另一个对话使用') : livePreview !== null && livePreview.status === 'error' ? (installFailed ? t('依赖安装失败') : t('预览编译失败')) : live && live.error ? t('预览运行异常') : !depsReady ? t('项目缺少依赖：点击安装，或在项目目录运行 npm install') : t('正在准备实时预览')),
              h('div', { className: 'rms-empty-hint' }, projectLocked || (livePreview !== null && livePreview.status === 'locked') ? t('同一项目同一时间只允许一个对话编译或渲染。请等另一个对话完成，或换一个项目目录。') : livePreview !== null && livePreview.status === 'error' ? tHost(String(livePreview.error)) || t('请查看右侧步骤记录') : live && live.error ? String(live.error) : !depsReady ? t('安装完成后会自动编译预览') : t('首次编译需要几秒，之后修改代码会自动更新')),
              !depsReady && !installing ? h('div', { className: 'rms-empty-actions' }, h('button', { className: 'rms-btn rms-btn-sm rms-btn-cyan', onClick: installDependencies }, t('安装依赖'))) : null,
            );

      // `data-conversation-composer-overlay` is the host's own contract for
      // full-column views (used by the official 上下文/trajectory view): the
      // width handles are hidden and the view area is sized by host CSS. The
      // composer seat itself is hidden by the scoped `.rms-root` rule in CSS.
      return h('div', { ref: rootRef, className: 'rms-root', 'data-rms-view': '', 'data-conversation-composer-overlay': '' },
        // ── Top bar ──────────────────────────────────────────────
        h('div', { className: 'rms-top' },
          h('img', { className: 'rms-logo', src: MASCOT_DATA_URI, alt: t('小奶蛙') }),
          h('div', null,
            h('div', { className: 'rms-title' }, 'MilkyFrog', h('span', null, '-Remotion')),
            h('div', { className: 'rms-sub' }, 'PIXEL VIDEO WORKBENCH'),
          ),
          h('div', { className: `rms-status ${busy !== null ? 'busy' : sessionId !== '' ? 'ok' : ''}` },
            h('span', { className: 'rms-dot' }),
            statusText,
          ),
          h('div', { className: 'rms-phase', style: { '--rms-phase-color': phaseInfo.color } }, h('i'), t(phaseInfo.label)),
          audio !== null
            ? h('div', { className: 'rms-audio', title: t('由 scripts/make-audio.mjs 合成的配乐，修改 src/score.json 后会自动重新生成') }, '♪ ', `${audio.bpm} BPM · ${Number(audio.seconds).toFixed(1)}s`)
            : null,
          compositions.length > 0 ? h('select', {
            className: 'rms-select',
            title: t('切换合成'),
            value: compositionId,
            onChange: (event) => { setCompositionId(event.target.value); setNotice(null); },
          }, compositions.map((item) => h('option', { key: item.id, value: item.id }, `${item.id} · ${item.width ?? '?'}×${item.height ?? '?'}`))) : null,
          h('div', { className: 'rms-spacer' }),
          h('button', { className: 'rms-btn', disabled: busy !== null || noProject || projectLocked, onClick: () => startRender('frame') }, t('渲染当前帧')),
          h('button', { className: 'rms-btn rms-btn-pink', disabled: busy !== null || noProject || projectLocked, onClick: () => setExportConfirm(true) }, t('导出成片')),
        ),

        progressVisible ? h('div', { className: 'rms-progress' + (progressIndeterminate ? ' indeterminate' : '') },
          h('span', { className: 'rms-progress-spark' }),
          h('div', { className: 'rms-progress-track' }, h('div', { className: 'rms-progress-fill', style: { width: progressPercent + '%' } })),
          h('span', { className: 'rms-progress-label' }, progressLabel),
        ) : null,

        // ── Main ─────────────────────────────────────────────────
        h('div', { className: 'rms-main' },
          h('div', { className: 'rms-stage' },
              h('div', { ref: screenRef, className: 'rms-screen-wrap' },
              h('div', { className: 'rms-screen', style: { width: box.width + 'px', height: box.height + 'px' } },
                previewBody,
                h('div', { className: 'rms-safe' }),
              ),
              h('div', { className: 'rms-screen-tag live', title: t('浏览器内实时渲染：修改代码或发送微调后会自动重新编译，无需先导出视频') }, liveReady ? t('● 实时预览') : t('○ 预览准备中')),
              h('div', { className: 'rms-screen-meta' }, t('{width} × {height} · {fps} 帧/秒', { width: canvas.width, height: canvas.height, fps })),
              busy !== null ? h('div', { className: 'rms-busy' },
                h('div', { className: 'rms-busy-box' },
                  h('div', { className: 'rms-spinner' }),
                  h('b', null, busy === 'video' ? t('正在导出成片') : t('正在渲染单帧')),
                  h('span', null, t('已用时 {clock}', { clock: clock(elapsed) })),
                ),
              ) : installing ? h('div', { className: 'rms-busy' },
                h('div', { className: 'rms-busy-box' },
                  h('div', { className: 'rms-spinner' }),
                  h('b', null, t('正在安装依赖（npm install）')),
                  h('span', null, deps.install.phase === 'browser' ? t('正在预下载渲染用浏览器（约 130 MB，仅此一次）') : t('首次安装需要 1–3 分钟，取决于网络；完成后会自动编译预览。')),
                  h('button', { className: 'rms-btn rms-btn-sm', onClick: cancelInstall }, t('取消安装')),
                ),
              ) : livePreview !== null && livePreview.status === 'building' ? h('div', { className: 'rms-busy' },
                h('div', { className: 'rms-busy-box' },
                  h('div', { className: 'rms-spinner' }),
                  h('b', null, t('正在编译实时预览')),
                  h('span', null, t('{progress}% · 修改代码后会自动重新编译', { progress: livePreview.progress })),
                ),
              ) : livePreview !== null && livePreview.status === 'error' ? h('div', { className: 'rms-busy' },
                h('div', { className: 'rms-busy-box' },
                  h('b', null, installFailed ? t('依赖安装失败') : t('实时预览编译失败')),
                  h('span', { className: 'rms-busy-error' }, tHost(String(livePreview.error)) || t('请查看右侧步骤记录')),
                  !depsReady ? h('button', { className: 'rms-btn rms-btn-sm rms-btn-cyan', onClick: installDependencies }, t('安装依赖')) : null,
                  h('button', { className: 'rms-btn rms-btn-sm rms-btn-cyan', onClick: rebuildPreview }, t('重新编译')),
                ),
              ) : null,
            ),
            h('div', { className: 'rms-transport' },
              h('button', { className: 'rms-btn rms-btn-sm rms-btn-ghost', disabled: !liveReady, onClick: togglePlay, title: live.playing ? t('暂停') : t('播放') }, live.playing ? '❚❚' : '▶'),
              h('button', { className: 'rms-btn rms-btn-sm rms-btn-ghost', disabled: frameIndex <= 0, onClick: () => seekTo(frameIndex - 1), title: t('上一帧') }, '◀'),
              h('input', {
                type: 'range', min: 0, max: maxFrame, value: Math.min(frameIndex, maxFrame), className: 'rms-range',
                onChange: (e) => seekTo(Number(e.target.value)),
              }),
              h('button', { className: 'rms-btn rms-btn-sm rms-btn-ghost', disabled: frameIndex >= maxFrame, onClick: () => seekTo(frameIndex + 1), title: t('下一帧') }, '▶'),
              h('span', { className: 'rms-transport-value' }, t('第 {frame} 帧 / 共 {total} 帧', { frame: Math.min(frameIndex, maxFrame), total: totalFrames })),
              h('input', {
                type: 'number', min: 0, max: maxFrame, value: frameIndex, className: 'rms-num',
                onChange: (e) => seekTo(Number(e.target.value) || 0),
              }),
              h('button', { className: 'rms-btn rms-btn-sm rms-btn-cyan', disabled: busy !== null || noProject || projectLocked, onClick: () => startRender('frame') }, t('渲染此帧')),
            ),
            h('div', { className: 'rms-shortcuts' }, t('快捷键：空格 播放/暂停 · ←/→ 逐帧 · J / K / L 快退 / 播放 / 快进')),
            h('div', { className: 'rms-quick rms-quick-stacked' },
              h('div', { className: 'rms-quick-row' },
                h('span', { className: 'rms-quick-label' }, t('比例')),
                ASPECTS.map((aspect) => h('button', {
                  key: aspect.id,
                  className: activeAspect !== undefined && activeAspect.id === aspect.id ? 'rms-chip rms-chip-active' : 'rms-chip',
                  style: { '--rms-chip-color': aspect.color },
                  onClick: () => selectAspect(aspect),
                }, t(aspect.label), h('small', null, aspect.note))),
                activeAspect === undefined ? h('span', { className: 'rms-badge-mini' }, t('自定义比例')) : null,
              ),
              h('div', { className: 'rms-quick-row' },
                h('span', { className: 'rms-quick-label' }, t('清晰度')),
                RESOLUTIONS.map((resolution) => {
                  const dims = dimensionsFor(activeAspect ?? ASPECTS[0], resolution.shortEdge);
                  return h('button', {
                    key: resolution.id,
                    className: activeResolution !== undefined && activeResolution.id === resolution.id ? 'rms-chip rms-chip-active' : 'rms-chip',
                    style: { '--rms-chip-color': resolution.color },
                    onClick: () => selectResolution(resolution),
                  }, resolution.label, h('small', null, `${dims.width} × ${dims.height}`));
                }),
              ),
            ),
          ),

          // ── Right inspector ───────────────────────────────────
          h('div', { className: 'rms-side' },
            h('div', { className: 'rms-tabs' },
              h('button', { className: tab === 'projects' ? 'rms-tab rms-tab-active' : 'rms-tab', onClick: () => setTab('projects') }, t('项目')),
              h('button', { className: tab === 'tune' ? 'rms-tab rms-tab-active' : 'rms-tab', onClick: () => setTab('tune') }, t('智能体')),
              h('button', { className: tab === 'canvas' ? 'rms-tab rms-tab-active' : 'rms-tab', onClick: () => setTab('canvas') }, t('画幅')),
              h('button', { className: tab === 'assets' ? 'rms-tab rms-tab-active' : 'rms-tab', onClick: () => setTab('assets') }, t('素材')),
              h('button', { className: tab === 'scenes' ? 'rms-tab rms-tab-active' : 'rms-tab', onClick: () => setTab('scenes') }, t('场景')),
              h('button', { className: tab === 'library' ? 'rms-tab rms-tab-active' : 'rms-tab', onClick: () => setTab('library') }, t('提示词')),
              h('button', { className: tab === 'review' ? 'rms-tab rms-tab-active' : 'rms-tab', onClick: () => setTab('review') }, t('审查')),
            ),

            tab === 'projects' ? h('div', { className: 'rms-pane' },
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title yellow' }, t('项目')),
                h('div', { className: 'rms-hint' }, t('选择一个已有项目，或从模板中心创建一个新的 Remotion 工程。')),
                h('div', { className: 'rms-fields' },
                  h('button', { className: 'rms-btn rms-btn-cyan', onClick: () => openNewProjectModal() }, t('＋ 新建项目')),
                  h('button', { className: 'rms-btn rms-btn-sm', onClick: () => openProjectPicker('project') }, t('选择项目目录')),
                ),
                projectDir !== '' ? h('div', { className: 'rms-path' }, projectDir) : h('div', { className: 'rms-hint' }, t('当前还没有绑定项目。')),
                recentProjects.length > 0 ? h('div', { className: 'rms-recent' },
                  h('div', { className: 'rms-label' }, t('最近项目')),
                  recentProjects.map((item) => h('button', {
                    key: item, className: 'rms-recent-item', title: item,
                    onClick: () => { commitProject(item); setNotice(t('已切换项目目录：{path}', { path: item })); },
                  }, item)),
                ) : null,
              ),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title cyan' }, t('模板中心')),
                templates.length === 0
                  ? h('div', { className: 'rms-hint' }, t('正在读取项目模板…'))
                  : h('div', { className: 'rms-template-grid' },
                    templates.map((item) => h('button', {
                      key: item.id,
                      className: 'rms-template-card',
                      onClick: () => openNewProjectModal(item.id),
                    },
                      h('b', null, t(item.title)),
                      h('span', null, tHost(item.description)),
                      h('em', null, t('{width} × {height} · {seconds} 秒', { width: item.width, height: item.height, seconds: Math.round(item.durationInFrames / 30) })),
                    )),
                  ),
              ),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title green' }, t('项目状态')),
                h('div', { className: 'rms-diag' },
                  h('div', null, h('b', null, t('工程：')), projectDir || t('未绑定')),
                  h('div', null, h('b', null, t('合成：')), compositionId),
                  h('div', null, h('b', null, t('预览：')), livePreview ? livePreview.status : t('未开始')),
                  h('div', null, h('b', null, t('变更：')), String(changes.length)),
                ),
              ),
            ) : null,

            tab === 'assets' ? h('div', { className: 'rms-pane' },
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title pink' }, t('素材库')),
                h('div', { className: 'rms-hint' }, t('素材保存在项目的 public/ 目录，可在 Remotion 中用 staticFile("文件名") 引用。')),
                h('div', { className: 'rms-fields' },
                  h('button', { className: 'rms-btn rms-btn-cyan', disabled: assetUploading || noProject, onClick: () => assetInputRef.current?.click() }, assetUploading ? t('正在上传…') : t('上传素材')),
                  h('button', { className: 'rms-btn rms-btn-sm', disabled: assetsLoading, onClick: refreshAssets }, t('刷新列表')),
                ),
                h('input', {
                  ref: assetInputRef, type: 'file', multiple: true, style: { display: 'none' },
                  onChange: (e) => { uploadAssetFiles(e.target.files); e.target.value = ''; },
                }),
                assetsLoading ? h('div', { className: 'rms-hint' }, t('正在读取素材…')) : assets.length === 0
                  ? h('div', { className: 'rms-hint' }, t('还没有素材。上传图片、视频或音频后会显示在这里。'))
                  : h('div', { className: 'rms-asset-grid' },
                    assets.map((asset) => {
                      const isImage = /\.(png|jpe?g|gif|webp|svg)$/iu.test(asset.name);
                      const isVideo = /\.(mp4|webm|mov)$/iu.test(asset.name);
                      return h('div', { key: asset.name, className: 'rms-asset-card' },
                        isImage ? h('img', { src: asset.url, alt: asset.name, loading: 'lazy' }) : isVideo ? h('video', { src: asset.url, muted: true, preload: 'metadata' }) : h('div', { className: 'rms-asset-file' }, 'FILE'),
                        h('b', { title: asset.name }, asset.name),
                        h('span', null, fmtBytes(asset.bytes)),
                        h('div', { className: 'rms-asset-actions' },
                          h('button', { className: 'rms-btn rms-btn-sm rms-btn-ghost', onClick: () => { void navigator.clipboard.writeText(`public/${asset.name}`).then(() => setNotice(t('路径已复制'))).catch(() => {}); } }, t('复制路径')),
                          h('button', { className: 'rms-btn rms-btn-sm rms-btn-ghost', onClick: () => deleteAssetFile(asset.name) }, t('删除')),
                        ),
                      );
                    }),
                  ),
              ),
            ) : null,

            tab === 'scenes' ? h('div', { className: 'rms-pane' },
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title purple' }, t('场景大纲')),
                h('div', { className: 'rms-hint' }, t('从源码中读取 Sequence 结构；点击场景可跳到对应起始帧。')),
                outline && outline.parser ? h('div', { className: 'rms-hint' }, t('解析器：{parser}', { parser: outline.parser === 'typescript-ast' ? 'TypeScript AST' : t('正则回退') })) : null,
                outlineLoading ? h('div', { className: 'rms-hint' }, t('正在解析场景…'))
                  : outline && outline.ok === true
                    ? h(React.Fragment, null,
                      outline.scenes.length === 0
                        ? h('div', { className: 'rms-hint' }, t('这个组件里没有发现 Sequence；可以在属性面板调整画布参数。'))
                        : h('div', { className: 'rms-scene-list' },
                          outline.scenes.map((scene) => h('button', {
                            key: scene.index,
                            className: sceneSelected === scene.index ? 'rms-scene active' : 'rms-scene',
                            onClick: () => {
                              setSceneSelected(scene.index);
                              setSceneDraft({ from: scene.from ?? 0, durationInFrames: scene.durationInFrames ?? 30 });
                              if (scene.from !== null && scene.from !== undefined) seekTo(Math.max(0, Math.min(maxFrame, scene.from)));
                            },
                          },
                            h('b', null, t('场景 {index} · {label}', { index: scene.index + 1, label: tHost(scene.label) })),
                            h('span', null, t('起始 {from} 帧 · 持续 {duration} 帧', { from: scene.from ?? '—', duration: scene.durationInFrames ?? '—' })),
                          )),
                        ),
                      outline.scenes.length > 0 ? h('div', { className: 'rms-timeline' },
                        h('div', { className: 'rms-timeline-ruler' }, h('span', null, '0'), h('span', null, t('{count} 帧', { count: outline.totalFrames }))),
                        h('div', { className: 'rms-timeline-track' },
                          outline.scenes.map((scene) => {
                            const total = Math.max(1, outline.totalFrames || totalFrames);
                            const start = Math.max(0, Number(scene.from) || 0);
                            const length = Math.max(1, Number(scene.durationInFrames) || Math.round(total / Math.max(1, outline.scenes.length)));
                            return h('div', {
                              key: scene.index,
                              className: 'rms-timeline-block',
                              style: { left: `${(start / total) * 100}%`, width: `${Math.min(100, (length / total) * 100)}%` },
                              title: scene.label,
                              onClick: () => seekTo(start),
                            }, scene.label);
                          }),
                        ),
                      ) : null,
                      h('div', { className: 'rms-path' }, outline.file || ''),
                    )
                    : h('div', { className: 'rms-error' }, outline && outline.error ? tHost(String(outline.error)) : t('还没有可解析的场景')),
              ),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title yellow' }, t('时间轴 / 关键帧编辑')),
                h('div', { className: 'rms-hint' }, t('当前选中：场景 {index}。修改 Sequence 的起始帧和持续帧，保存后会写入源码并记录为可回滚变更。', { index: sceneSelected + 1 })),
                h('div', { className: 'rms-fields' },
                  h('div', { className: 'rms-field' }, h('div', { className: 'rms-label' }, t('起始帧')), h('input', { type: 'number', className: 'rms-input', value: sceneDraft.from, min: 0, onChange: (e) => setSceneDraft((v) => ({ ...v, from: Number(e.target.value) })) })),
                  h('div', { className: 'rms-field' }, h('div', { className: 'rms-label' }, t('持续帧')), h('input', { type: 'number', className: 'rms-input', value: sceneDraft.durationInFrames, min: 1, onChange: (e) => setSceneDraft((v) => ({ ...v, durationInFrames: Number(e.target.value) })) })),
                ),
                h('button', { className: 'rms-btn rms-btn-cyan', disabled: busy !== null || noProject, onClick: applySceneTiming }, t('应用场景时间')),
              ),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title cyan' }, t('属性面板')),
                h('div', { className: 'rms-fields' },
                  h('div', { className: 'rms-field' }, h('div', { className: 'rms-label' }, t('宽度')), h('input', { type: 'number', className: 'rms-input', value: compositionDraft.width, min: 16, max: 7680, onChange: (e) => setCompositionDraft((v) => ({ ...v, width: Number(e.target.value) })) })),
                  h('div', { className: 'rms-field' }, h('div', { className: 'rms-label' }, t('高度')), h('input', { type: 'number', className: 'rms-input', value: compositionDraft.height, min: 16, max: 7680, onChange: (e) => setCompositionDraft((v) => ({ ...v, height: Number(e.target.value) })) })),
                ),
                h('div', { className: 'rms-fields' },
                  h('div', { className: 'rms-field' }, h('div', { className: 'rms-label' }, t('帧率（帧/秒）')), h('input', { type: 'number', className: 'rms-input', value: compositionDraft.fps, min: 1, max: 120, onChange: (e) => setCompositionDraft((v) => ({ ...v, fps: Number(e.target.value) })) })),
                  h('div', { className: 'rms-field' }, h('div', { className: 'rms-label' }, t('总帧数')), h('input', { type: 'number', className: 'rms-input', value: compositionDraft.durationInFrames, min: 1, max: 100000, onChange: (e) => setCompositionDraft((v) => ({ ...v, durationInFrames: Number(e.target.value) })) })),
                ),
                h('div', { className: 'rms-fps-presets' },
                  h('span', { className: 'rms-quick-label' }, t('常用帧率')),
                  FPS_PRESETS.map((value) => h('button', {
                    key: value,
                    className: Number(compositionDraft.fps) === value ? 'rms-chip rms-chip-active' : 'rms-chip',
                    style: { '--rms-chip-color': '#4be1ff' },
                    onClick: () => setCompositionDraft((v) => ({ ...v, fps: value })),
                  }, t('{count} 帧', { count: value }))),
                ),
                h('button', { className: 'rms-btn rms-btn-cyan', disabled: busy !== null || noProject, onClick: applyCompositionDraft }, t('应用属性')),
                h('div', { className: 'rms-hint' }, t('会修改 Root.tsx 中当前 Composition 的 width / height / fps / durationInFrames，并记录为一次可回滚变更。')),
              ),
            ) : null,

            tab === 'tune' ? h('div', { className: 'rms-pane' },
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title pink' }, t('自然语言微调')),
                h('textarea', {
                  ref: promptRef,
                  value: prompt,
                  placeholder: t('描述你想怎么调整画面，例如：「让标题在一秒内放大进入」「整体换成暖色调」…'),
                  className: 'rms-textarea',
                  onChange: (e) => setPrompt(e.target.value),
                  onKeyDown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) sendFineTune(); },
                }),
                h('div', { className: 'rms-fields' },
                  h('button', { className: 'rms-btn rms-btn-pink', style: { flex: '1 1 auto' }, disabled: busy !== null, onClick: () => sendFineTune() }, t('发给智能体')),
                ),
                h('div', { className: 'rms-hint' }, t('按 Ctrl + Enter 快速发送。智能体会修改代码，左侧实时预览会在 2~3 秒内自动重建。')),
              ),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title purple' }, t('常用指令')),
                h('div', { className: 'rms-quick' },
                  FEATURED_PROMPTS.map((item) => h('button', {
                    key: item.label,
                    className: 'rms-chip',
                    style: { '--rms-chip-color': item.color },
                    onClick: () => fillPrompt(t(item.text)),
                  }, t(item.label))),
                ),
                h('button', {
                  className: 'rms-btn rms-btn-sm rms-quick-more',
                  onClick: () => setQuickOpen((value) => !value),
                }, quickOpen ? t('收起指令') : t('展开全部指令（{count}）', { count: QUICK_PROMPTS_FLAT.length })), 
                quickOpen ? h('div', { className: 'rms-prompt-groups' },
                  QUICK_PROMPT_GROUPS.map((group) => h('div', { key: group.id, className: 'rms-prompt-group' },
                    h('div', { className: 'rms-prompt-group-title', style: { color: group.color } }, t(group.title)),
                    h('div', { className: 'rms-quick' },
                      group.items.map((item) => h('button', {
                        key: item.label,
                        className: 'rms-chip',
                        style: { '--rms-chip-color': group.color },
                        onClick: () => fillPrompt(t(item.text)),
                      }, t(item.label))),
                    ),
                  )),
                ) : null,
              ),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title green' }, t('当前工程')),
                h('div', { className: 'rms-stat-grid' },
                  h('div', { className: 'rms-stat-card' }, h('span', null, t('画幅')), h('b', null, `${canvas.width}×${canvas.height}`)),
                  h('div', { className: 'rms-stat-card' }, h('span', null, t('帧率')), h('b', null, t('{fps} 帧/秒', { fps }))),
                  h('div', { className: 'rms-stat-card' }, h('span', null, t('总帧数')), h('b', null, String(totalFrames))),
                  h('div', { className: 'rms-stat-card' }, h('span', null, t('合成')), h('b', null, compositionId)),
                ),
                h('div', { className: 'rms-path' }, projectDir),
              ),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title purple' }, t('工作流')),
                h('div', { className: 'rms-tip' },
                  h('div', { className: 'rms-tip-line' }, h('b', null, '01'), t('在左侧预览里看画面，用底部滑杆挑帧。')),
                  h('div', { className: 'rms-tip-line' }, h('b', null, '02'), t('把想改的地方用自然语言说给智能体。')),
                  h('div', { className: 'rms-tip-line' }, h('b', null, '03'), t('实时预览确认效果，满意后导出成片。')),
                ),
              ),
              history.length > 0 ? h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title green' }, t('最近发送')),
                h('div', { className: 'rms-history' },
                  history.map((item, index) => h('div', { key: index, className: 'rms-history-item' }, item)),
                ),
              ) : null,
              notice !== null ? h('div', { className: 'rms-error' }, notice) : null,
              hostError !== null && hostError !== undefined ? h('div', { className: 'rms-error' }, String(hostError)) : null,
            ) : null,

            tab === 'canvas' ? h('div', { className: 'rms-pane' },
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title cyan' }, t('画幅比例')),
                h('div', { className: 'rms-preset-grid' },
                  ASPECTS.map((aspect) => h('button', {
                    key: aspect.id,
                    className: activeAspect !== undefined && activeAspect.id === aspect.id ? 'rms-preset rms-preset-active' : 'rms-preset',
                    style: { '--rms-chip-color': aspect.color },
                    onClick: () => selectAspect(aspect),
                  }, h('b', null, t(aspect.label)), h('span', null, aspect.note))),
                ),
              ),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title pink' }, t('输出分辨率')),
                h('div', { className: 'rms-quick' },
                  RESOLUTIONS.map((resolution) => {
                    const dims = dimensionsFor(activeAspect ?? ASPECTS[0], resolution.shortEdge);
                    return h('button', {
                      key: resolution.id,
                      className: activeResolution !== undefined && activeResolution.id === resolution.id ? 'rms-chip rms-chip-active' : 'rms-chip',
                      style: { '--rms-chip-color': resolution.color },
                      onClick: () => selectResolution(resolution),
                    }, resolution.label, h('small', null, `${dims.width} × ${dims.height}`));
                  }),
                ),
                h('div', { className: 'rms-hint' }, t('当前输出：{width} × {height}。先选比例，再选清晰度；下方可手动微调。', { width: canvas.width, height: canvas.height })),
              ),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title yellow' }, t('自定义画幅')),
                h('div', { className: 'rms-fields' },
                  h('div', { className: 'rms-field' }, h('div', { className: 'rms-label' }, t('宽度（像素）')), h('input', num('width'))),
                  h('div', { className: 'rms-field' }, h('div', { className: 'rms-label' }, t('高度（像素）')), h('input', num('height'))),
                ),
                h('button', { className: 'rms-btn rms-btn-cyan', disabled: busy !== null, onClick: applyCanvas }, t('应用画幅')),
                h('div', { className: 'rms-hint' }, t('应用后智能体会修改 Composition 的宽高，实时预览会自动重建。')),
              ),
              h('div', { className: 'rms-divider' }),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title green' }, t('工程')),
                h('div', { className: 'rms-fields' },
                  h('div', { className: 'rms-field', style: { flex: '1 1 auto' } }, h('div', { className: 'rms-label' }, t('项目目录')), h('input', {
                    type: 'text', value: projectDraft, className: 'rms-input', placeholder: 'D:\\path\\to\\remotion-project',
                    onChange: (e) => setProjectDraft(e.target.value),
                    onBlur: () => commitProject(projectDraft),
                    onKeyDown: (e) => { if (e.key === 'Enter') commitProject(projectDraft); },
                  })),
                  h('button', { className: 'rms-btn rms-btn-sm', style: { alignSelf: 'flex-end' }, onClick: () => openProjectPicker('project') }, t('浏览')),
                ),
                recentProjects.length > 0 ? h('div', { className: 'rms-recent' },
                  h('div', { className: 'rms-label' }, t('最近项目')),
                  recentProjects.map((item) => h('button', {
                    key: item,
                    className: 'rms-recent-item',
                    title: item,
                    onClick: () => { commitProject(item); setNotice(t('已切换项目目录：{path}', { path: item })); },
                  }, item)),
                ) : null,
                h('div', { className: 'rms-field' }, h('div', { className: 'rms-label' }, t('入口文件')), h('input', {
                  type: 'text', value: entryPoint, className: 'rms-input', placeholder: 'src/index.ts',
                  onChange: (e) => setEntryPoint(e.target.value),
                })),
                h('div', { className: 'rms-fields' },
                  h('div', { className: 'rms-field', style: { flex: '2 1 0' } }, h('div', { className: 'rms-label' }, t('合成编号')), h('input', {
                    type: 'text', value: compositionId, className: 'rms-input',
                    onChange: (e) => setCompositionId(e.target.value),
                  })),
                  h('button', { className: 'rms-btn rms-btn-sm', style: { alignSelf: 'flex-end' }, onClick: () => loadMeta() }, t('读取工程信息')),
                ),
                meta && meta.ok === true ? h('div', { className: 'rms-note' },
                  t('已识别 {count} 个合成：', { count: compositions.length }),
                  compositions.map((item) => t('{id}（{width}×{height} · {fps} 帧/秒 · {duration} 帧）', { id: item.id, width: item.width ?? '?', height: item.height ?? '?', fps: item.fps ?? '?', duration: item.durationInFrames ?? '?' })).join('; '),
                ) : meta && meta.ok === false ? h('div', { className: 'rms-hint' }, t('未能读取工程信息：{message}', { message: tHost(meta.error) || t('未知原因') })) : null,
                h('div', { className: 'rms-path' }, projectDir),
              ),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title purple' }, t('画幅建议')),
                h('div', { className: 'rms-tip' },
                  h('div', { className: 'rms-tip-line' }, h('b', null, t('横屏')), t('课程、演示、B 站长视频。')),
                  h('div', { className: 'rms-tip-line' }, h('b', null, t('竖屏')), t('抖音、视频号、Reels 短视频。')),
                  h('div', { className: 'rms-tip-line' }, h('b', null, t('方形')), t('小红书、朋友圈、图文卡片。')),
                ),
              ),
            ) : null,

            tab === 'library' ? h('div', { className: 'rms-pane' },
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title yellow' }, t('提示词库')),
                h('div', { className: 'rms-hint' }, t('内置预设 + 我的提示词，点击填入微调输入框；本地导入可永久保存到用户数据目录。')),
                h('input', {
                  type: 'text',
                  className: 'rms-input',
                  value: docQuery,
                  placeholder: t('搜索提示词…'),
                  onChange: (e) => setDocQuery(e.target.value),
                }),
                docsLoading
                  ? h('div', { className: 'rms-hint' }, t('正在读取提示词库…'))
                  : h('div', { className: 'rms-prompt-list' },
                    filteredDocs.length === 0
                      ? h('div', { className: 'rms-hint' }, t('没有匹配的提示词文档'))
                      : filteredDocs.map((doc) => h('button', {
                        key: doc.id,
                        type: 'button',
                        className: selectedDoc !== undefined && selectedDoc.id === doc.id ? 'rms-prompt-item active' : 'rms-prompt-item',
                        onClick: () => setSelectedDocId(doc.id),
                      }, h('b', null, doc.title), h('span', null, t('{source} · {count} 字', { source: doc.local === true ? t('临时文件') : doc.source === 'user' ? t('我的预设') : t('预设文档'), count: String(doc.content || '').length })))),
                  ),
              ),
              selectedDoc !== undefined ? h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title pink' }, selectedDoc.title, h('span', { className: 'rms-doc-source' }, selectedDoc.local === true ? t('临时文件') : selectedDoc.source === 'user' ? t('我的预设') : t('内置预设'))),
                h('textarea', { className: 'rms-doc-body', readOnly: true, value: selectedDoc.content }),
                h('div', { className: 'rms-fields' },
                  h('button', { className: 'rms-btn rms-btn-cyan', style: { flex: '1 1 auto' }, onClick: () => applyPromptDoc(selectedDoc) }, t('填入微调输入框')),
                  h('button', { className: 'rms-btn', onClick: () => copyPromptDoc(selectedDoc) }, t('复制内容')),
                  selectedDoc.source === 'user' ? h('button', { className: 'rms-btn rms-btn-danger', onClick: () => deletePromptDoc(selectedDoc) }, t('删除')) : null,
                ),
              ) : null,
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title green' }, t('导入本地提示词')),
                h('div', { className: 'rms-fields' },
                  h('button', { className: 'rms-btn rms-btn-pink', style: { flex: '1 1 auto' }, onClick: () => { setPromptImportMode('save'); fileInputRef.current?.click(); } }, t('保存到我的提示词库')),
                  h('button', { className: 'rms-btn', onClick: () => { setPromptImportMode('temp'); fileInputRef.current?.click(); } }, t('仅本次使用')),
                ),
                h('input', {
                  ref: fileInputRef,
                  type: 'file',
                  accept: '.md,.txt,text/markdown,text/plain',
                  style: { display: 'none' },
                  onChange: (e) => {
                    const file = e.target.files && e.target.files[0];
                    importPromptFile(file, promptImportMode);
                    e.target.value = '';
                  },
                }),
                h('div', { className: 'rms-hint' }, t('支持 Markdown / 纯文本，最大 512 KB。保存版写入用户数据目录（升级不覆盖）；临时版仅当前页面有效。')),
              ),
            ) : null,

            tab === 'review' ? h('div', { className: 'rms-pane' },
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title yellow' }, renderQueue.length > 0 ? t('渲染队列（{count}）', { count: renderQueue.length }) : t('渲染队列')),
                busy !== null ? h('div', { className: 'rms-queue-item running' }, h('b', null, busy === 'video' ? t('正在导出成片') : t('正在渲染单帧')), h('span', null, clock(elapsed))) : null,
                renderQueue.length === 0 && busy === null ? h('div', { className: 'rms-hint' }, t('队列空闲。渲染中再次点击渲染会自动排队。')) : null,
                renderQueue.map((job) => h('div', { key: job.id, className: 'rms-queue-item' },
                  h('b', null, job.kind === 'video' ? t('导出成片') : t('渲染第 {frame} 帧', { frame: job.frameIndex })),
                  h('span', null, job.compositionId),
                  h('button', { className: 'rms-btn rms-btn-sm rms-btn-ghost', onClick: () => cancelQueuedRender(job.id) }, t('取消')),
                )),
              ),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title green' }, historyEntries.length > 0 ? t('渲染历史（{count}）', { count: historyEntries.length }) : t('渲染历史')),
                h('div', { className: 'rms-fields' },
                  h('button', { className: 'rms-btn rms-btn-sm', disabled: historyLoading, onClick: refreshHistory }, historyLoading ? t('读取中…') : t('刷新历史')),
                ),
                historyEntries.length === 0
                  ? h('div', { className: 'rms-hint' }, t('还没有成片或单帧记录。'))
                  : h('div', { className: 'rms-history-list' },
                    historyEntries.slice(0, 12).map((entry) => h('div', { key: entry.name, className: 'rms-history-row' },
                      h('b', { title: entry.name }, entry.name),
                      h('span', null, t('{kind} · {size}', { kind: entry.kind === 'video' ? t('成片') : t('单帧'), size: fmtBytes(entry.bytes) })),
                      h('a', { className: 'rms-btn rms-btn-sm rms-btn-ghost', href: entry.url, download: entry.name }, t('下载')),
                    )),
                  ),
              ),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title pink' }, t('诊断')),
                h('div', { className: 'rms-diag' },
                  h('div', null, h('b', null, 'Host: '), tHost(hostError) || t('正常')), 
                  h('div', null, h('b', null, t('预览：')), livePreview ? `${livePreview.status}${livePreview.error ? ' / ' + tHost(livePreview.error) : ''}` : t('未开始')), 
                  h('div', null, h('b', null, t('最近错误：')), tHost(lastError) || tHost(hostError) || (livePreview && tHost(livePreview.error)) || t('无')), 
                ),
                h('div', { className: 'rms-fields' },
                  h('button', { className: 'rms-btn rms-btn-sm', onClick: () => { void navigator.clipboard.writeText(JSON.stringify({ hostError, preview: livePreview, meta, lastError: lastError || hostError || (livePreview && livePreview.error) || null }, null, 2)).then(() => setNotice(t('诊断信息已复制'))).catch(() => setNotice(t('复制失败'))); } }, t('复制诊断信息')),
                  livePreview && livePreview.status === 'error' ? h('button', { className: 'rms-btn rms-btn-sm rms-btn-cyan', onClick: rebuildPreview }, t('重新编译')) : null,
                ),
              ),
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title purple' }, t('导出确认')),
                h('div', { className: 'rms-hint' }, approvedForExport ? t('已确认导出。修改代码或发送微调后会重新变为草稿。') : t('最终导出前需要在这里确认。确认后仍可修改，每次修改都会自动撤销批准。')),
                h('button', { className: 'rms-btn rms-btn-pink', disabled: busy !== null || noProject || projectLocked, onClick: () => setExportConfirm(true) }, t('确认并导出成片')),
              ),
              changes.length > 0 ? h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title green' }, t('变更记录（{count}）', { count: changes.length })),
                h('div', { className: 'rms-changes' },
                  changes.slice().reverse().map((change) => h('div', { key: change.id, className: 'rms-change' },
                    h('div', { className: 'rms-change-head' },
                      h('b', null, change.time),
                      h('span', null, change.note || t('代码变更')),
                      h('span', { className: 'rms-spacer' }),
                      h('button', { className: 'rms-btn rms-btn-sm rms-btn-ghost', onClick: async () => {
                        try {
                          const query = new URLSearchParams({ sessionId, changeId: change.id });
                          const res = await fetch(`${API}/change?${query.toString()}`, { headers: { accept: 'application/json' } });
                          const body = await res.json();
                          if (body && body.ok === true && body.change) setDiffDetail(body.change);
                          else setNotice(t('读取变更详情失败'));
                        } catch (error) { setNotice(t('读取变更详情失败：{message}', { message: tHost(String(error?.message ?? error)) })); }
                      } }, t('查看 Diff')),
                      h('button', { className: 'rms-btn rms-btn-sm rms-btn-ghost', onClick: () => revertChange(change.id) }, t('回滚')),
                    ),
                    (change.files || []).map((file) => h('div', { key: file.path, className: 'rms-change-file' },
                      h('em', { className: file.status === 'deleted' ? 'del' : '' }, file.status === 'added' ? t('新增') : file.status === 'deleted' ? t('已删除') : t('修改')),
                      file.path,
                      h('span', null, t('{before} → {after} 行', { before: file.beforeLines ?? '?', after: file.afterLines ?? '?' })),
                    )),
                    change.preview ? h('pre', { className: 'rms-diff' }, change.preview) : null,
                  )),
                ),
              ) : null,
              h('div', { className: 'rms-sec' },
                h('div', { className: 'rms-sec-title cyan' }, t('运行状态')),
                h('div', { className: 'rms-stat-grid' },
                  h('div', { className: 'rms-stat-card' }, h('span', null, t('当前任务')), h('b', null, busy === null ? t('空闲') : busy === 'video' ? t('导出成片') : t('渲染单帧'))),
                  h('div', { className: 'rms-stat-card' }, h('span', null, t('已用时')), h('b', null, busy === null ? '—' : clock(elapsed))),
                  h('div', { className: 'rms-stat-card' }, h('span', null, t('单帧')), h('b', null, frame ? fmtBytes(frame.bytes) : t('无'))),
                  h('div', { className: 'rms-stat-card' }, h('span', null, t('成片')), h('b', null, video ? fmtBytes(video.bytes) : t('无'))),
                ),
                video !== null ? h('div', { className: 'rms-fields' },
                  h('a', { className: 'rms-btn rms-btn-sm', href: video.url, download: 'remotion-video.mp4' }, t('下载成片')),
                  frame !== null ? h('a', { className: 'rms-btn rms-btn-sm', href: frame.url, download: 'remotion-frame.png' }, t('下载单帧')) : null,
                ) : frame !== null ? h('a', { className: 'rms-btn rms-btn-sm', href: frame.url, download: 'remotion-frame.png' }, t('下载单帧')) : null,
                video !== null ? h('video', { className: 'rms-video-mini', src: video.url, controls: true, preload: 'metadata' }) : null,
              ),
              h('div', { className: 'rms-sec rms-sec-grow' },
                h('div', { className: 'rms-sec-title yellow' }, t('步骤记录')),
                h('div', { className: 'rms-log-tools' },
                  [['all', t('全部')], ['render', t('渲染')], ['agent', t('智能体')], ['err', t('异常')]].map(([value, label]) =>
                    h('button', { key: value, className: filter === value ? 'rms-chip rms-chip-active' : 'rms-chip', onClick: () => setFilter(value) }, label)),
                  h('div', { className: 'rms-spacer' }),
                  h('button', { className: 'rms-chip', onClick: () => setLocalLog([]) }, t('清空本地记录')),
                ),
                h('div', { ref: logRef, className: 'rms-log' },
                  visibleLogs.length === 0
                    ? h('div', { className: 'rms-log-empty' }, h('b', null, t('还没有步骤记录')), h('span', null, t('修改代码或发送微调后，这里会显示每一步的进度。')))
                    : visibleLogs.map((entry, index) => h('div', { key: index, className: 'rms-log-line' + (entry.kind === 'err' ? ' err' : entry.kind === 'agent' ? ' ok' : '') },
                        h('span', { className: 'rms-log-time' }, entry.time), entry.line)),
                ),
              ),
              hostError !== null && hostError !== undefined ? h('div', { className: 'rms-error' }, String(hostError)) : null,
            ) : null,
          ),
        ),
        newProjectOpen ? h('div', { className: 'rms-modal-mask', onClick: () => setNewProjectOpen(false) },
          h('div', { className: 'rms-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('新建 Remotion 项目'), onClick: (e) => e.stopPropagation() },
            h('h3', null, t('新建 Remotion 项目')),
            h('div', { className: 'rms-fields' },
              h('div', { className: 'rms-field', style: { flex: '1 1 0' } }, h('div', { className: 'rms-label' }, t('项目名称')), h('input', {
                type: 'text', className: 'rms-input', value: newProjectName, placeholder: 'my-remotion-video',
                onChange: (e) => setNewProjectName(e.target.value),
              })),
            ),
            h('div', { className: 'rms-field' },
              h('div', { className: 'rms-label' }, t('父目录')),
              h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
                h('input', {
                  type: 'text', className: 'rms-input', value: newProjectParent, placeholder: t('选择或输入父目录，例如 C:\\Users\\you\\Videos'),
                  style: { flex: '1 1 auto' },
                  onChange: (e) => setNewProjectParent(e.target.value),
                }),
                h('button', { className: 'rms-btn rms-btn-sm', onClick: () => openProjectPicker('parent') }, t('浏览')),
              ),
            ),
            h('div', { className: 'rms-label' }, t('选择模板')),
            h('div', { className: 'rms-template-grid' },
              templates.map((item) => h('button', {
                key: item.id,
                className: newProjectTemplate === item.id ? 'rms-template-card active' : 'rms-template-card',
                onClick: () => setNewProjectTemplate(item.id),
              },
                h('b', null, t(item.title)),
                h('span', null, tHost(item.description)),
                h('em', null, t('{width} × {height} · {frames} 帧', { width: item.width, height: item.height, frames: item.durationInFrames })),
              )),
            ),
            h('div', { className: 'rms-hint' }, t('会创建一个完整可渲染的 Remotion 工程，并自动在后台安装依赖（npm install，首次约 1–3 分钟）。')),
            h('label', { className: 'rms-check' },
              h('input', { type: 'checkbox', checked: autoInstall, onChange: (e) => toggleAutoInstall(e.target.checked) }),
              h('span', null, t('创建后自动安装依赖（npm install）')),
            ),
            h('div', { className: 'rms-modal-actions' },
              h('button', { className: 'rms-btn rms-btn-ghost', onClick: () => setNewProjectOpen(false) }, t('取消')),
              h('button', { className: 'rms-btn rms-btn-cyan', disabled: creatingProject || newProjectName.trim() === '' || newProjectTemplate === '', onClick: createProjectFromTemplate }, creatingProject ? t('正在创建…') : t('创建项目')),
            ),
          ),
        ) : null,

        diffDetail ? h('div', { className: 'rms-modal-mask', onClick: () => setDiffDetail(null) },
          h('div', { className: 'rms-modal rms-diff-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': diffDetail.note || t('变更 Diff'), onClick: (e) => e.stopPropagation() },
            h('h3', null, diffDetail.note || t('变更 Diff')),
            h('div', { className: 'rms-hint' }, t('{count} 个文件 · {time}', { count: (diffDetail.files || []).length, time: diffDetail.time || '' })),
            (diffDetail.files || []).map((file) => h('div', { key: file.path, className: 'rms-change-file' },
              h('em', null, file.status || 'modified'), file.path, h('span', null, t('{before} → {after} 行', { before: file.beforeLines ?? '?', after: file.afterLines ?? '?' })),
            )),
            h('pre', { className: 'rms-diff rms-diff-large' }, diffDetail.preview || t('没有可展示的 diff。')),
            h('div', { className: 'rms-modal-actions' },
              h('button', { className: 'rms-btn rms-btn-ghost', onClick: () => setDiffDetail(null) }, t('关闭')),
            ),
          ),
        ) : null,

        pickerOpen ? h('div', { className: 'rms-modal-mask', onClick: () => setPickerOpen(false) },
          h('div', { className: 'rms-modal rms-dir-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('选择项目目录'), onClick: (e) => e.stopPropagation() },
            h('h3', null, t('选择项目目录')),
            h('div', { className: 'rms-dir-path', title: pickerPath }, pickerPath || t('选择一个目录')),
            h('div', { className: 'rms-fields' },
              h('button', { className: 'rms-btn rms-btn-sm', disabled: pickerLoading || pickerParent === '', onClick: () => browseTo(pickerParent) }, t('上级目录')),
              h('button', { className: 'rms-btn rms-btn-sm', disabled: pickerLoading, onClick: () => browseTo(pickerPath) }, t('刷新')),
            ),
            pickerError !== null ? h('div', { className: 'rms-error' }, pickerError) : null,
            pickerLoading ? h('div', { className: 'rms-dir-empty' }, t('正在读取目录…')) : h('div', { className: 'rms-dir-list' },
              pickerDirs.length === 0
                ? h('div', { className: 'rms-dir-empty' }, t('这个目录下没有子文件夹'))
                : pickerDirs.map((name) => h('button', { key: name, className: 'rms-dir-item', onClick: () => browseTo(joinPath(pickerPath, name)) }, `📁 ${name}`)),
            ),
            h('div', { className: 'rms-modal-actions' },
              h('button', { className: 'rms-btn rms-btn-ghost', onClick: () => setPickerOpen(false) }, t('取消')),
              h('button', { className: 'rms-btn rms-btn-cyan', disabled: pickerPath === '', onClick: () => chooseProject(pickerPath) }, t('使用此目录')),
            ),
          ),
        ) : null,

        exportConfirm ? h('div', { className: 'rms-modal-mask', onClick: () => setExportConfirm(false) },
          h('div', { className: 'rms-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('确认导出成片'), onClick: (e) => e.stopPropagation() },
            h('h3', null, t('确认导出成片？')),
            h('p', null, t('导出会用 Remotion CLI 渲染全部帧，生成 MP4。导出期间不能修改项目。')),
            h('div', { className: 'rms-modal-meta' },
              h('div', null, t('画幅'), h('b', null, `${canvas.width} × ${canvas.height}`)), 
              h('div', null, t('帧率'), h('b', null, t('{fps} 帧/秒', { fps }))), 
              h('div', null, t('时长'), h('b', null, t('{seconds} 秒', { seconds: (totalFrames / Math.max(1, fps)).toFixed(1) }))), 
              h('div', null, t('总帧数'), h('b', null, String(totalFrames))),
            ),
            h('p', null, t('当前阶段：{phase}。确认后会记录「用户已确认导出」，若之后修改代码会自动撤销批准。', { phase: t(phaseInfo.label) })),
            h('div', { className: 'rms-modal-actions' },
              h('button', { className: 'rms-btn rms-btn-ghost', onClick: () => setExportConfirm(false) }, t('再改改')),
              h('button', { className: 'rms-btn rms-btn-pink', disabled: busy !== null, onClick: confirmExport }, t('确认导出')),
            ),
          ),
        ) : null,
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        localeRuntime = ctx.locale || null;
        ctx.effect(() => {
          const tag = document.createElement('style');
          tag.dataset.plugin = 'milkyfrog-remotion';
          tag.textContent = CSS;
          document.head.appendChild(tag);
          return () => tag.remove();
        });

        // The tab bar is host-owned and React re-renders its labels (and can
        // re-mount the bar anywhere in the tree on conversation switches), so
        // watch the whole document but debounce: at most one decoration pass
        // per 120 ms, and a pass is a querySelectorAll over the tab buttons.
        ctx.effect(() => {
          let scheduled = false;
          const schedule = () => {
            if (scheduled) return;
            scheduled = true;
            window.setTimeout(() => {
              scheduled = false;
              decorateViewTab();
            }, 120);
          };
          const observer = new MutationObserver(schedule);
          observer.observe(document.body, { childList: true, subtree: true });
          decorateViewTab();
          return () => observer.disconnect();
        });

        ctx.slots.inject('conversation.view', () => ctx.slots.register({
          name: 'conversation.view',
          id: 'milkyfrog-remotion',
          order: 20,
          label: () => 'MilkyFrog',
          inject: (sessionId) => ({ sessionId }),
        }, WorkbenchPanel));
      },
    };
  },
});
