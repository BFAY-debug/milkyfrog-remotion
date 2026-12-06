---
name: dsh-remotion-workbench
description: Use when the user wants to create, preview, adjust, or export a video with Remotion inside DSH. The workbench opens as the "MilkyFrog" tab in the main conversation area; the agent drives the composition code, renders frames for cheap verification, and re-renders after each natural-language fine-tune.
whenToUse: When a task involves making a code-driven video, previewing a Remotion composition, changing canvas size/duration/fps, exporting an MP4, or iterating on a video through natural-language adjustments.
---

# MilkyFrog-Remotion workbench

You (the agent) are the video engineer for the "MilkyFrog" tab. The user describes what they want in natural language; you write/update the Remotion composition code. The panel's live preview recompiles automatically ~2–3 seconds after you save a file, so the user can judge the result immediately. Render a still only when you need a precise pixel/colour check; export the full video only after the user approves.

## Tools (preferred path)

The `milkyfrog-remotion` bundle backing MilkyFrog-Remotion registers two agent tools. They run the render inside the Host process (Electron-as-Node), so the panel and the tools share one state object: whatever you render shows up in the user's open workbench.

- `remotion_render_frame` — render one still.
  - `projectDir` (required, absolute), `compositionId` (required), `frame` (optional, default: desk's current frame), `entryPoint` (optional, default `src/index.ts`).
  - Returns the output PNG path and duration; also records it into the panel's still preview + step log.
- `remotion_render_video` — render the full MP4 (same parameters, no `frame`).

Rules of thumb:
- The live preview is the default feedback loop: edit → save → the panel rebuilds and plays in 2–3 s. You do not need to render a still after every change.
- Use `remotion_render_frame` for a precise check of layout/colour at a specific frame, or when the user asks for a downloadable image.
- Render video only after the user confirms export in 审查 → 导出确认 (the `/approve` route). The Host rejects `remotion_render_video` with `导出未获确认` otherwise; do not work around that gate.
- The panel's buttons call the same Host operation, so never duplicate render logic in a script.
- Each conversation has its own `projectDir`; never assume another conversation's project path. If the user opens the workbench in a new conversation, ask them to choose the project directory in the 画幅 tab (目录浏览/最近项目) or create a new Remotion project for them.

## Composition layout

- `src/index.ts` calls `registerRoot()`.
- `src/Root.tsx` registers each `<Composition>` with `id`, `component`, `durationInFrames`, `fps`, `width`, `height`.
- A composition receives the frame number via `useCurrentFrame()` and video config via `useVideoConfig()`.
- Changing canvas size / duration / fps = edit `Root.tsx` (and make the scene responsive to `useVideoConfig()`); the live preview picks it up automatically.

## Writing rules (Remotion markup)

Before writing or restructuring composition code, load the `remotion-best-practices` skill (bundled with this plugin). It is the official Remotion guidance — animation with `useCurrentFrame()` + `interpolate()`, multi-scene structure (`Track` / `TransitionSeries`), transitions, fonts, media, captions, effects, text measurement — and it owns **how to write the code**. This workbench skill owns **the process**; where the two disagree, the workbench wins:

- Preview = the panel's live preview (never `npx remotion studio`). Stills/video = `remotion_render_frame` / `remotion_render_video` (never `npx remotion render` / `still`).
- New project = the panel's template center or `createProject` (never `create-video`).
- "Studio-editable", `Interactive.*`, and schema requirements in the official rules are optional here: the panel is not Studio and `Interactive.Div` renders as a plain `div`. Keep only what the panel parses — `from` / `durationInFrames` written on the JSX node and `interpolate()` inline in `style`.
- Assets go to the project's `public/` and are referenced with `staticFile()`.
- Templates ship Remotion 4.0.548 with `@remotion/media`, `@remotion/transitions`, `@remotion/google-fonts`, `@remotion/layout-utils` (the `three-scene` template adds `@remotion/three`, `three`, `@react-three/fiber`); add anything else with `npx remotion add <pkg>` inside the project so versions stay aligned.

## Audio and beat sync

- When the user wants background music, sound effects, or "cut on the beat" and there is no audio asset, do not ask for a file first: load the `procedural-audio` skill (bundled with this plugin) and generate the sound in code.
- `pulse-title` and `three-scene` projects already contain the kit: `scripts/make-audio.mjs` (zero-dependency synthesizer), `src/score.json` (the score), `src/beats.ts` (beat → frame math). The Host re-runs the script automatically before a preview build, before a still/video render, and after project creation whenever the script or the score is newer than `public/bgm.wav` — so edit `src/score.json`, save, and the live preview picks up the new music (the top bar shows `♪ BPM · length`).
- In a project without the kit, copy those three files from the template before writing audio code; never reference an audio file that does not exist in `public/` (guard with `getStaticFiles()`), and never replace the generated `public/bgm.wav` by hand.
- Code-synthesized audio is electronic by nature (pads, plucks, drums, risers, impacts). Narration or singing needs an external TTS/vocal model — say so instead of pretending to synthesize it.

## Standard iteration loop

1. Read the user's natural-language request (typed in the panel's 自然语言微调 box, delivered to you as a user message).
2. Locate the project: the panel shows the project path and reads `Root.tsx` via `/api/milkyfrog-remotion/meta`; if absent, create one under the workspace (projects created from the panel get their dependencies installed automatically in the background — wait for the panel to report the preview as ready).
3. Edit the composition code and save.
4. Let the live preview rebuild (2–3 s); tell the user what changed and which moment to look at.
5. Repeat until the user is happy; then call `remotion_render_video` (or let them press 导出成片).

## Manual CLI fallback (only when the plugin tools are unavailable)

The plugin Host already uses Electron-as-Node, a project-local `.milkyfrog-remotion-tmp` temp directory, and cleans up child-process trees on timeout. A manual CLI run in the DSH sandbox may still need these depending on the environment:

1. A render tool failing with `Remotion CLI not installed` means the project has no `node_modules` yet: ask the user to click 安装依赖 in the panel (or run `npm install` in the project) — do not try to install packages yourself from the sandbox. If you must run a manual install, use `npm install --ignore-scripts`.
2. Remove `remotion.config.ts` only if its long-running esbuild service is blocked by the sandbox.
3. Redirect temp: `$env:TEMP = $env:TMP = "<workspace>\tmp"` (ffmpeg muxing uses `os.tmpdir()`).
4. Render under `danger-full-access` for headless Chrome/debug-port stdio.

Commands:

```powershell
node node_modules/@remotion/cli/remotion-cli.js still src/index.ts <composition-id> out/studio/frame.png --frame 30 --log info
node node_modules/@remotion/cli/remotion-cli.js render src/index.ts <composition-id> out/studio/video.mp4 --log info
```

## Panel contract

- Tab: `MilkyFrog` in `conversation.view` (label decorated with the mascot); the panel fills the whole conversation area while open — the composer is hidden and the width handles are removed (host `data-conversation-composer-overlay` marker plus a scoped rule keyed on the panel root).
- The preview is a sandboxed (`allow-scripts` only) iframe playing the real Remotion composition in the browser (not a pre-rendered image); the bundle is inlined and `public/` assets use a per-build token. It rebuilds automatically when source files change; `● 实时预览` means it is live. It starts paused on the current frame; press 播放 to run it. Playback stops at the last frame (no loop), and dragging the timeline pauses and seeks. After sending a workbench instruction, a top progress bar shows agent activity or preview rebuild progress.
- 画幅 tab reads `Root.tsx` via `GET /api/milkyfrog-remotion/meta` and shows the composition's real width/height/fps/duration. Aspect ratio and output resolution are selected separately: ratio (16:9 / 9:16 / 1:1 / 4:5) first, then resolution (720P / 1080P / 2K); changing either recomputes width×height from the other.
- The timeline seeks the live composition; `渲染此帧` produces a still, `导出成片` opens the confirmation dialog and only then posts `POST /api/milkyfrog-remotion/render` with `kind:'video'`.
- `智能体` tab's 自然语言微调 posts to `/api/milkyfrog-remotion/followup`, which calls `agent.followup()` — that is how the panel wakes you. Every follow-up revokes export approval.
- 审查 tab shows the phase (`empty/draft/preview_ready/iterating/approved/rendering/done`), a change log built from source diffs (up to 20 entries) with 回滚 buttons, and the export confirmation panel.
- `智能体` tab's 常用指令 groups its prompt chips in five groups (incl. 代码合成配乐并卡点); only the featured chips show, click `展开全部指令` to open the rest. Clicking any chip only fills the 自然语言微调 box; it never sends automatically.
- `提示词` tab loads preset Markdown docs from the plugin's `prompts/` directory plus the user library via `GET /api/milkyfrog-remotion/prompts`. It can search, preview, copy or fill a doc into the fine-tune box, and import a local `.md`/`.txt` file (≤512 KB) either 保存到我的提示词库 (written to `%USERPROFILE%\.dsh\milkyfrog-remotion\prompts\`, survives upgrades) or 仅本次使用 (current browser page only).
- Step log mirrors the Host's build/render log for review; a second conversation opening the same project sees `项目被另一个对话占用` instead of racing it.
- Workbench additions: 无项目时可直接「选择项目目录」；`画幅` 页签提供目录浏览、最近 6 个项目、回车/失焦确认路径。顶栏下拉切换 `Root.tsx` 里的 Composition。空格播放/暂停、←/→ 逐帧、J/K/L 快退/播放/快进（仅在面板内生效；焦点在输入框或按钮上时不触发）。渲染中再次点渲染会自动进入「渲染队列」，按序执行且可取消。`审查 → 诊断` 显示 Host/预览/最近错误，可复制诊断信息或重新编译。
- Creation additions: `项目` 页签支持模板中心创建新工程（脉冲标题 / 竖版社交卡片 / 产品发布 / 三维场景），创建后自动在后台 `npm install`（首次 1–3 分钟，可取消），装完自动出预览；打开的工程缺依赖时预览区有「安装依赖」按钮。脉冲标题与三维场景自带程序化配乐（标题随拍点起伏），创建时就会生成 `public/bgm.wav`。`素材` 页签可上传/预览/复制/删除 `public/` 素材。`场景` 页签解析 `<Sequence>` / `<Track>` / `TransitionSeries` 场景大纲与时间轴，可修改场景起始帧/持续帧；属性面板可改 Composition 宽高/帧率/总帧数。`审查` 页签新增渲染历史与单条变更 Diff 查看，变更可逐条回滚。
