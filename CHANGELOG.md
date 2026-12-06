# Changelog

## 0.1.1 — 2026-12-06

**程序化音频与卡点**

- 内置零依赖合成器 `templates/make-audio.mjs`：鼓组、拨弦（Karplus-Strong）、铺底、贝斯、riser / whoosh / impact，乐谱用 `src/score.json` 描述（BPM、小节、和弦进行、琶音、鼓型），输出 16-bit 立体声 WAV，总线压缩 + 归一化。
- 「脉冲标题」模板改为随配乐卡点：标题每拍回弹、光晕与强调条随小节推进，时长对齐整小节（120 BPM、30 fps 时每拍 15 帧）；`src/beats.ts` 与合成脚本共用同一份乐谱，换 BPM 只改一处。
- Host 自动同步：编译实时预览前、出帧 / 出片前、模板建工程后，只要 `scripts/make-audio.mjs` 或 `src/score.json` 比 `public/bgm.wav` 新就重新运行脚本；面板顶栏显示 BPM 与时长，日志记录重新生成结果。
- 新增「三维场景」模板：Three.js 光柱阵列随节拍起伏、镜头环绕，同样自带程序化配乐（`@remotion/three` + `@react-three/fiber` 8.x，React 18.3.1）。
- 新增技能 `procedural-audio`：乐谱字段、卡点写法、合成 API 与常见配方；工作台技能与「转场与音频」提示词改为「没有音频素材先用代码合成」；常用指令新增「代码合成配乐并卡点」。

**内部**

- 项目模板从 `index.js` 的内联字符串迁到 `templates.mjs` + `templates/`（场景源码是真实文件，可直接编辑）。
- 新增 `tests/audio.test.mjs`（WAV 头、节拍对齐、乐谱校验、模板完整性），`npm run check` 同时检查 `templates.mjs`。

## 0.1.0 — 2026-12-03

首个公开发布版，品牌名与包名统一为 **MilkyFrog-Remotion**（bundle id `milkyfrog-remotion`）。

**视图与预览**

- 对话主区域的「MilkyFrog」视图：实时预览 Remotion 合成，视图打开时占满整列并隐藏输入框，标签文字前带有小奶蛙图标；宿主重绘标签时由面板以 120ms 去抖观察器补回。
- 预览使用 `sandbox="allow-scripts"` 的 opaque-origin iframe；静态资源按预览版本签发临时 token；预览构建按 epoch 原子切换，切换项目期间的过期结果直接丢弃。
- 面板中英双语：文案以中文为源，语言跟随 DSH locale 服务，运行时未挂载时回退到浏览器语言；Host 侧提示与错误在面板内同步翻译。

**渲染与导出**

- `remotion_render_frame` / `remotion_render_video` 两个 agent 工具与面板按钮共用 Host 渲染逻辑；成片导出需在「审查」页签确认后进行。
- 渲染队列按会话分键并限制 30 条，刷新后恢复；渲染历史可回看成片与单帧。
- 渲染子进程按进程树结束（Windows 用 `taskkill /T`，其他平台按进程组），Chrome / ffmpeg 不残留。

**项目与模板**

- 项目目录选择、最近项目、模板中心（脉冲标题 / 竖版社交卡片 / 产品发布），生成 `milkyfrog.project.json` 项目清单。
- 创建工程后自动在后台安装依赖（`npm install --ignore-scripts`，沿用本机 npm 配置），可选预下载渲染浏览器，装完自动编译预览；预览区可取消；打开的工程缺依赖时提供「安装依赖」按钮；不再把别的项目的 `node_modules` 链接进新工程。
- 模板工程基于 Remotion 4.0.548，内置 `@remotion/media`、`@remotion/transitions`、`@remotion/google-fonts`、`@remotion/layout-utils`（React 18.3.1）。
- 项目锁 + 引用计数 + 空闲 TTL：同一项目同一时间只允许一个对话编译或渲染；属性面板与场景时序编辑走同一把锁，并在写入前校验文件未被并发修改。

**创作工具**

- 画幅比例与分辨率、Composition 切换、快捷键（空格、方向键、J/K/L，仅在焦点位于面板内时生效）。
- 自然语言微调、提示词库（内置预设 + 用户提示词永久保存，保存版写入用户数据目录）、素材库（上传 / 预览 / 删除）。
- 场景大纲与时间轴 / 关键帧时间编辑：大纲优先用 TypeScript AST 解析，支持嵌套 Sequence、Studio 风格 Track、Series / TransitionSeries 累计偏移与过渡重叠，帧数可写成 `3 * fps`、`durationInFrames / 2` 这类表达式；编辑时大纲为每个场景记录父级起点，写回相对帧并拒绝早于父级起点的值。

**审查与回滚**

- 变更 Diff、逐条回滚（回滚后重读完整快照，只删除该条变更新增的文件）、渲染历史、导出确认。

**内置技能**

- `dsh-remotion-workbench`：工作流技能（改代码 → 实时预览 → 单帧确认 → 成片导出），含「写法规则」衔接与覆盖条款。
- `remotion-best-practices`：Remotion 写法规则，整理自官方 remotion-dev/skills（commit `10b5cd0`，对应 4.0.548），收录 markup（不含 maps）/ captions / multimedia / interactivity 共 45 篇，`NOTICE.md` 记录来源与改动。
- 两个技能由 Host 通过 `ctx.skills.registerProvider` 注册进会话技能目录。

**安全**

- 所有 HTTP 路由先经过 DSH 的 `connection.requestRejection` 信任校验。
- `entryPoint` 必须是项目目录内的相对路径；素材 / 输出路径限定在项目目录内。
- `/asset` 与 `/preview/public` 对 `text/html` / `image/svg+xml` 类型在顶层导航时加 `Content-Security-Policy: sandbox`，项目 / 素材里的 HTML 或 SVG 不会在 DSH 源下执行脚本；文件响应带 `X-Content-Type-Options: nosniff`。
- 面板弹窗支持 Esc 关闭，并带 `role="dialog"` / `aria-modal` / `aria-label`。

**工程与发布**

- `npm test`：发布清单测试（清单、locale、详情文档、图标、技能 frontmatter、提示词文件、`@deepseek-ai/*` 导入与 peer 依赖一致性、入口文件语法）+ 场景大纲解析器单测；`npm run test:clean-profile` 在临时 DSH_HOME 中把打包产物装进干净 profile 验证。
- `.github/workflows/release.yml`：tag `v*` 自动打包并上传 Release，tag 须与 `package.json` 版本一致。
- `README.en.md`、`.gitattributes`（`* text=auto eol=lf`）、`docs/preview.jpg` 工作台截图（不进发布包）。
