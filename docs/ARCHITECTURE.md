# MilkyFrog-Remotion (milkyfrog-remotion)

一个适配 DSH 的插件 bundle：把 Remotion「用代码做视频」的工作流，做成主对话区里的「MilkyFrog」标签页。agent 负责写/改 composition 代码，面板负责浏览器内实时预览、画幅切换、单帧检查与成片导出。

## 组成

| 层 | 文件 | 职责 |
| --- | --- | --- |
| host | `index.js` | 注册 `remotion_render_frame` / `remotion_render_video` 两个 agent 工具；按源码指纹用 `@remotion/bundler` 增量编译浏览器预览；暴露 `/api/milkyfrog-remotion/*` HTTP 路由；每个会话一份 desk 状态；用 Electron-as-Node 直接跑 Remotion CLI。 |
| browser | `client.js` | 往 `conversation.view` 环注册「MilkyFrog」标签；全屏工作台：沙箱 iframe 实时播放、帧滑杆、画幅预设、工程识别、项目选择/最近项目、渲染队列、合成切换、快捷键、错误诊断、自然语言微调、步骤审查日志；界面文案中英双语（`t()` 翻译面板自身文案，`tHost()` 映射 Host 侧中文提示，语言跟随 DSH locale 服务）。 |
| skill | `skills/dsh-remotion-workbench.md` | 教会 agent 作为视频工程师工作：改代码→实时预览自动重建→单帧确认→成片导出。 |
| skill | `skills/remotion-best-practices/` | Remotion 写法规则（整理自官方 remotion-dev/skills，45 篇，`NOTICE.md` 记录来源）；只管「代码怎么写」，流程以工作台技能为准。 |
| skill | `skills/procedural-audio.md` | 用代码合成配乐与音效、画面卡点：`score.json` 字段、合成 API、`src/beats.ts` 换算。 |
| prompt | `prompts/01-07*.md` | 内置提示词预设（只读）；用户导入的提示词保存在 DSH 用户目录 `milkyfrog-remotion/prompts/`。 |
| template | `templates.mjs` + `templates/` | 内置项目模板（脉冲标题 / 竖版社交卡片 / 产品发布 / 三维场景）：场景源码是真实文件，建工程时按模板参数填充；带配乐的模板附带 `scripts/make-audio.mjs`、`src/score.json`、`src/beats.ts`。 |
| locale | `locale/en.json`、`locale/zh.json` | 插件元数据（标题/描述/详情文件）。 |
| test | `tests/manifest.test.mjs`、`tests/sequence-parser.test.mjs`、`tests/clean-profile.test.mjs` | 发布清单、场景大纲解析器、干净 profile 安装验证。 |
| doc | `docs/` | 架构（本文件）、扩展点 `EXTENSIBILITY.md`、项目说明 `PROJECT-INTRODUCTION.md`、插件详情页 `DETAIL.zh.md` / `DETAIL.en.md`、详情图 `preview.svg`。 |

两个技能不放在 profile 的 skills 目录里，而是由 Host 在 `apply()` 中通过 `ctx.skills.registerProvider` 直接注册进会话技能目录（与 DSH 内置技能同 rank，`source: bundled`）；DSH 只会把目录下第一层的 `*.md` 或 `<目录>/SKILL.md` 识别为技能，所以 `remotion-best-practices/` 内部的规则文件不会被当成独立技能。

## 架构（一条操作，两个调用方）

```
用户自然语言
   │
   ├─ 面板「自然语言微调」──POST /api/milkyfrog-remotion/followup──▶ agent.followup()
   │                                                              │
   │                                                       agent 改 composition 代码
   │                                                              │
   │                                           源码 mtime+size 指纹变化（面板每 1.2s 轮询 /state）
   │                                                              │
   │                                            host 用 @remotion/bundler 增量编译
   │                                                              │
   │                                            沙箱 iframe 重新加载 → 立即逐帧播放
   │
   └─ 面板「渲染当前帧 / 导出成片」──POST /api/milkyfrog-remotion/render──▶ Remotion CLI 最终渲染
```

- 实时预览是浏览器内真正的 Remotion 渲染：`previewPage` 先 `remotion_setBundleMode('evaluation')` 取 composition，再切 `'composition'` 模式，由 iframe 内的 `requestAnimationFrame` 时钟驱动 `remotion_setFrame(frame)`；播放/暂停/seek 通过 `postMessage` 控制。
- 工具 `remotion_render_frame` / `remotion_render_video` 与面板按钮调用**同一个** host 渲染函数，避免两套逻辑。
- 每个会话（sessionId）一份 desk：`projectDir`、`compositionId`、`entryPoint`、`frameIndex`、`busy`、`frame`、`video`、`preview`、`logs`、`error`，以及 `phase`、`approvedForExport`、`changes`、`snapshot`。`projectDir` 存在当前会话自己的 localStorage key `rms.projectDir:<sessionId>`，不再跨对话继承。
- 项目级锁 `projectLocks`：同一个项目目录同时只允许一个对话编译预览或渲染；lease 引用计数、2 小时 TTL；不同对话打开同一项目时显示「项目被另一个对话占用」。预览 iframe 使用 `sandbox="allow-scripts"`（opaque origin），每个构建生成临时 token 供 iframe 读取 `public/` 资源。
- 每次预览编译前读取项目快照并与上一版做行级 diff，记录到 `changes`（最多 20 条）；审查页可一键回滚到任一变更之前。
- 渲染进程：打包版 DSH 里 `process.execPath` 是 `DeepSeek Harness.exe`，以 `ELECTRON_RUN_AS_NODE=1` 当 Node 用（实测 v24）；临时目录重定向到 `<projectDir>/.milkyfrog-remotion-tmp`，避开沙箱对系统 TEMP 的限制。

## HTTP 路由

普通 API 先过 `connection.requestRejection(req)` 的信任校验；`/preview/public/*` 额外接受与当前预览构建绑定的随机 token（供 sandbox iframe 读取静态资源）。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/milkyfrog-remotion/state?sessionId=` | 返回该会话 desk 快照（面板每 1.2s 轮询）；query 可带 `projectDir/compositionId/entryPoint`，并按源码指纹自动触发预览编译。 |
| POST | `/api/milkyfrog-remotion/render` | `{sessionId, kind:'frame'\|'video', projectDir, compositionId, frameIndex}`，202 立即返回，后台渲染；`kind:'video'` 必须先经 `/approve` 确认，否则 409「导出未获确认」。 |
| POST | `/api/milkyfrog-remotion/approve` | `{sessionId}`，把当前会话标记为「已批准导出」，阶段变为 `approved`。 |
| POST | `/api/milkyfrog-remotion/revert` | `{sessionId, changeId}`，把项目文件恢复到该变更之前的快照，并移除这条变更记录。 |
| POST | `/api/milkyfrog-remotion/followup` | `{sessionId, text}` → `agent.followup(createUserMessage(...))`，唤醒 agent；发送后自动撤销导出批准并进入 `iterating`。 |
| GET | `/api/milkyfrog-remotion/prompts` | 返回内置 `prompts/*.md` / `*.txt` 与用户提示词目录的 `{id, filename, title, content, source, readOnly}` 列表，供「提示词」页签展示。 |
| POST | `/api/milkyfrog-remotion/prompts/import` | `{filename, content}`，把本地 `.md` / `.txt` 提示词永久写入用户数据目录。 |
| POST | `/api/milkyfrog-remotion/prompts/delete` | `{id}`，删除用户提示词；内置预设只读。 |
| GET | `/api/milkyfrog-remotion/browse?path=` | 返回目录列表（默认用户主目录），供「选择项目目录」弹窗浏览文件夹；只列目录，不读取文件内容。 |
| GET | `/api/milkyfrog-remotion/templates` | 返回内置项目模板（脉冲标题 / 竖版社交卡片 / 产品发布 / 三维场景）。 |
| | POST | `/api/milkyfrog-remotion/project/create` | `{sessionId,parentDir,name,templateId,autoInstall}`，创建模板工程；`autoInstall !== false` 时紧接着在后台启动依赖安装（见下一条），否则直接编译预览。不再把别的项目的 `node_modules` 链接进来——每个项目独立安装，避免项目之间互相污染依赖。 |
| | POST | `/api/milkyfrog-remotion/project/install` | `{sessionId,projectDir?,warmBrowser?,cancel?}`。启动后台安装任务：用 Electron-as-Node 直接运行本机 npm 的 `npm-cli.js install --ignore-scripts --no-audit --no-fund`（沿用用户 npm 配置，不经过 cmd shim），成功后可选执行 `remotion browser ensure` 预下载 Chrome Headless Shell（约 130 MB，否则首次渲染时下载），然后自动编译预览；`cancel: true` 结束任务（依赖已装完则只取消浏览器预下载）。同一项目同一时间只允许一个对话安装；返回 202 与 `install` 状态，进度通过 `/state` 的 `deps.install` 轮询。 |
| GET | `/api/milkyfrog-remotion/history?sessionId=` | 返回 `out/studio` 下已渲染的图片/视频记录。 |
| GET/HEAD | `/api/milkyfrog-remotion/output?sessionId=&name=` | 下载渲染历史文件（支持 Range/HEAD）。 |
| GET | `/api/milkyfrog-remotion/assets?sessionId=` | 列出项目 `public/` 素材。 |
| POST | `/api/milkyfrog-remotion/assets/upload` | `{sessionId,projectDir,filename,data}`，base64 上传素材（≤20 MB）。 |
| POST | `/api/milkyfrog-remotion/assets/delete` | 删除 `public/` 内素材。 |
| GET/HEAD | `/api/milkyfrog-remotion/asset?sessionId=&path=` | 读取 `public/` 素材，带目录穿越防护。 |
| GET | `/api/milkyfrog-remotion/outline?sessionId=&compositionId=` | 优先用 TypeScript AST 解析组件文件中的 `<Sequence>`/`<Track>`/`Series`/`TransitionSeries`（帧数支持 `3 * fps` 等表达式，fps/总帧数取自合成元数据），失败回退正则；返回场景大纲/时间轴。 |
| POST | `/api/milkyfrog-remotion/composition/update` | 修改 `Root.tsx` 的 Composition 宽高/帧率/总帧数并记录变更。 |
| POST | `/api/milkyfrog-remotion/sequence/update` | 修改指定场景节点（Sequence / Track 子元素 / TransitionSeries 场景）的起始帧/持续帧并记录变更；入参为绝对帧，写回时减去大纲给出的 `relativeTo`（父级起点），早于父级起点的值报错。 |
| GET | `/api/milkyfrog-remotion/change?sessionId=&changeId=` | 返回单条变更的文件快照与 diff 预览。 |
| GET | `/api/milkyfrog-remotion/file?sessionId=&kind=frame\|video` | 输出文件流，支持 Range（视频拖动）。 |
| GET | `/api/milkyfrog-remotion/capabilities` | 返回产品版本、API v1、数据 schema 版本与能力列表。 |
| GET | `/api/milkyfrog-remotion/diag` | 精简运行时诊断（electron / node，不暴露路径、PID 或环境变量）。 |
| GET | `/api/milkyfrog-remotion/meta?projectDir=&entryPoint=` | 解析 `Root.tsx` 里的 `<Composition>`，返回 id/宽高/帧率/总帧数。 |
| POST | `/api/milkyfrog-remotion/preview/build` | `{sessionId, projectDir, entryPoint, force}`，强制/触发一次预览 bundle 编译。 |
| GET | `/api/milkyfrog-remotion/preview/page?sessionId=&compositionId=&v=` | 预览 iframe 的 HTML 外壳（未就绪返回 409）；bundle 内联注入以适配 sandbox opaque origin。 |
| GET | `/api/milkyfrog-remotion/preview/bundle.js?sessionId=` | 编译后的 Remotion bundle（保留给调试/兼容；预览页不再外链加载）。 |
| GET | `/api/milkyfrog-remotion/preview/public/<sessionId>/<token>/*` | bundle 的静态资源（图片/字体/音频等，带目录穿越防护和 preview token）。 |

## 交互闭环

1. 用户在「对话」里说想做什么视频。
2. agent 建/改 Remotion 项目；面板发现源码变化后自动编译，实时预览默认暂停在当前帧，点播放后才开始播放。
3. 用户在「MilkyFrog」里看实时预览、拖时间轴、点画幅预设、输入自然语言微调；常用指令会先填入输入框并聚焦，确认后再发送。
4. 「应用画幅」把目标尺寸发给 agent（agent 改 `Root.tsx` 的 `width/height`；预览自动更新）。
5. 满意后到「审查 → 导出确认」点「确认并导出成片」，确认弹窗显示画幅/帧率/时长；确认后才允许 `remotion_render_video` 和 `kind:'video'` 渲染。
6. 阶段机：`empty → draft → preview_ready → iterating → approved → rendering → done`；任何代码变更/微调都会把 `approved` 撤回为 `iterating`，必须重新确认。

## 工作台体验：项目、合成与队列

- 项目选择：无项目时可直接「选择项目目录」；画幅页签支持浏览文件夹、最近 6 个项目、回车/失焦确认路径。
- 合成切换：顶栏下拉选择 `Root.tsx` 中的 Composition；切换后画幅、总帧数和预览同步刷新。
- 快捷键：空格播放/暂停，←/→ 逐帧，J/K/L 快退/播放/快进；只在焦点位于面板内部时生效，输入框与按钮上不触发，不影响宿主其他区域。
- 渲染队列：渲染中再次点「渲染当前帧」或「导出成片」会自动排队，当前任务结束后按序执行，可取消待执行任务；待执行队列按会话写入浏览器 localStorage（`rms.renderQueue:<sessionId>`，最多 30 条），刷新页面后仍会恢复。
- 错误诊断：审查页「诊断」显示 Host 状态、预览状态、最近错误；支持复制诊断信息与一键重新编译。

## 工作台体验：创作与审查

- 项目模板中心：右栏「项目」页签可选择内置模板（脉冲标题 / 竖版社交卡片 / 产品发布 / 三维场景）创建新工程；创建后在后台自动执行 `npm install`（沿用本机 npm 配置，`--ignore-scripts`），可选预下载渲染浏览器，装完自动编译预览。每个项目独立安装，不与其它项目共享 `node_modules`。 脉冲标题与三维场景自带程序化配乐：编译预览、出帧、出片前，Host 发现 `scripts/make-audio.mjs` 或 `src/score.json` 比 `public/bgm.wav` 新，就用 Electron-as-Node 运行脚本重新生成（30 s 超时，失败只记日志、不阻断），`scripts/` 也在源码指纹与变更快照的遍历范围内。
- 成片中心：审查页「渲染历史」列出 `out/studio` 的图片/视频，可下载或复用。
- 素材库：素材页支持上传、预览、复制路径与删除项目 `public/` 下的素材，上传上限 20 MB。
- 场景大纲 + 属性面板：自动解析组件文件中的 `<Sequence>`，显示场景列表与时间轴；属性面板可修改 Composition 宽高/帧率/总帧数。
- 时间轴/关键帧编辑：选择场景后可修改 `起始帧`/`持续帧`，保存会写入源码并记录为可回滚变更；场景大纲优先走 TypeScript AST，支持嵌套 Sequence、Studio 风格 Track（子节点自带 `from`/`durationInFrames`）与 Series / TransitionSeries 的累计偏移和过渡重叠，帧数可写成 `N * fps`、`durationInFrames / 2` 这类表达式。
- 发布验证：`npm run test:clean-profile` 在临时 DSH_HOME 中用打包产物安装到干净 profile，并校验 bundle 与 `id: milkyfrog-remotion`；`npm test` 校验发布清单。
- 变更 Diff/逐条回滚：审查页的变更记录支持查看单条 diff、逐条回滚和撤销。

## 全屏布局与宿主结构依赖

全屏工作台只依赖宿主已有的结构：面板根节点带 `data-conversation-composer-overlay` 标记（与官方「上下文」视图相同，宿主 CSS 据此隐藏宽度拖拽条并给视图区固定高度），再加一条只在面板存在时生效的规则隐藏输入框；标签上的吉祥物由一个 120ms 去抖的观察器补回（宿主会重绘标签）。依赖宿主的 `[data-conversation-scroll]` / `[data-composer-seat]` / `[data-conversation-tabs]` 属性名；面板高度按 `[data-conversation-scroll]` 的底边计算，取不到时回退到窗口高度。

## 安装

```text
plugin_manager install_bundle(target = "<本目录绝对路径>")
```

或 DSH 的 Plugins → Add plugin 选择本目录。装上后刷新 Web GUI，在任一对话顶部出现「MilkyFrog」标签。

## 沙箱渲染注意

Host 实际内置：Electron-as-Node 运行、项目内 `.milkyfrog-remotion-tmp` 临时目录、子进程树超时清理。`--ignore-scripts` 与删除 `remotion.config.ts` 只在特定沙箱环境需要，手动 CLI 调试时按报错决定是否使用，详见 `skills/dsh-remotion-workbench.md`。

## 提示词体系

- 常用指令：按「画面与构图 / 动画与节奏 / 文字与字幕 / 配色与风格 / 声音与转场」五组，共 29 条；默认只显示精选 8 条，点「展开全部指令」查看紧凑分组，条目只填入微调输入框，不自动发送。
- 提示词库：Host 合并读取插件内置 `prompts/` 与用户数据目录 `%USERPROFILE%\.dsh\milkyfrog-remotion\prompts\`，通过 `GET /api/milkyfrog-remotion/prompts` 返回；面板「提示词」页签可搜索、预览、复制或填入微调输入框。
- 本地文件：支持导入 `.md` / `.txt` 文件（≤512 KB）；「保存到我的提示词库」会永久写入用户数据目录，插件升级不覆盖；「仅本次使用」只保留在当前页面内存。
- 数据目录：首次启动时创建 `%USERPROFILE%\.dsh\milkyfrog-remotion\settings.json`（schemaVersion: 1）与 `prompts/`。

## 版本

对外只有一个版本：`0.1.0`（见 `package.json`），功能清单见 `CHANGELOG.md`。
