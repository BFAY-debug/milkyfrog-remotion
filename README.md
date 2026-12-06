<div align="center">

# MilkyFrog-Remotion

**DeepSeek Harness 的 Remotion 视频工作台插件：在对话里说需求，Agent 写代码，每一帧都看得见、管得住**

[简体中文](README.md) · **[English](README.en.md)**

> MilkyFrog-Remotion 是社区维护的 DSH 插件，与 DeepSeek AI、Remotion 团队均无隶属关系。

<img src="docs/preview.jpg" alt="MilkyFrog-Remotion 工作台截图：实时预览、画幅设置与右侧功能页签">

</div>

Agent 会写 Remotion 代码，但你看不见它改成了什么样，也没法中途插手；市面上的「AI 做视频」要么是抽卡式的生成模型，要么得自己敲代码。这个插件走第三条路：**你用嘴说需求，Agent 在对话里写代码；画面是确定、可编辑的 React 组件，每一帧都看得见、管得住。**

## 功能概览

- **对话内工作台**：在对话主区域以「MilkyFrog」标签页打开，打开时占满整列；Agent 负责编写和修改 composition 代码，工作台负责看效果、做微调、出成片。
- **实时预览**：Host 用项目自带的 `@remotion/bundler` 编译，浏览器内播放、暂停、逐帧 seek；改完代码自动重建。
- **单帧与成片**：`remotion_render_frame` 几秒出一张图检查构图，`remotion_render_video` 导出成片；Agent 工具与面板按钮共用同一套渲染逻辑。
- **项目与模板**：选择项目目录、最近项目、模板中心（脉冲标题 / 竖版社交卡片 / 产品发布 / 三维场景），一键生成可运行的 Remotion 工程，并在后台自动安装依赖（`npm install`）和预下载渲染浏览器，装完直接出预览。
- **创作工具**：画幅比例与分辨率、Composition 切换、自然语言微调、提示词库（内置预设 + 我的提示词）。
- **场景与素材**：场景大纲（`Sequence` / `Track` / `TransitionSeries`）、时间轴、关键帧时间编辑、素材上传 / 预览 / 删除。
- **审查与回滚**：变更记录、行级 Diff、逐条回滚、渲染历史、导出确认。
- **内置 Remotion 写法规则**：把官方最佳实践（动画、多场景、转场、字体、音视频、字幕、特效……）直接装进 Agent 的技能目录，写代码前自动参考。
- **程序化配乐与卡点**：没有音频素材也能出声——零依赖的合成脚本按 `score.json` 生成配乐与音效，画面随拍点起伏；改完乐谱，预览自动重新生成。
- **中英双语界面**：跟随 DSH 的语言设置自动切换，Host 侧提示与错误同步翻译。

## 设计原则

- **代码即视频**：画面是 React 组件，不是模型抽出来的；改一句提示词等于改几行代码，同一个描述永远得到同一个结果。
- **全程可见**：Agent 每改一次代码，预览几秒内重建；它不会盲改，你也不会等到最后才发现方向错了。
- **出片双闸**：整片渲染只在你点「确认导出」之后才会发生，面板和 Agent 都绕不过去；确认绑定你审查过的那份代码——改代码、发微调、切项目任一发生就失效，所以永远不会导出你没看过的版本。
- **先单帧、再整片**：核对用「渲染帧」，几秒一张；几分钟的整片只在确认后才跑，不浪费你的时间。
- **改坏了能退**：每次改动都有记录和行级 Diff，可逐条回滚；回滚前先快照，不会误删源码。
- **官方写法内置**：Agent 写代码前会查 Remotion 官方规则（动画、转场、字体、字幕……），少踩坑、少返工。

## 适合 / 不适合


| 适合                                                             | 不适合                                     |
| ------------------------------------------------------------------ | -------------------------------------------- |
| 片头片尾、产品发布片、竖版卡片、数据动画、带字幕和转场的讲解视频 | 要抽卡式生成真实画面的（请用视频生成模型） |
| 所有「能用代码描述」的视频                                       | 导入已有视频做精剪（请用剪辑软件）         |

## 安装

需要已安装并能正常运行的 DeepSeek Harness（Web 或桌面版）。三种方式任选其一。

### 方式一：在 DSH 界面里安装（推荐）

1. 打开 **Plugins → Add plugin / 添加插件 → 安装第三方插件**。
2. 填入包名 `milkyfrog-remotion`（已发布到 npm），或 GitHub 仓库地址 `https://github.com/BFAY-debug/milkyfrog-remotion`（本地开发时填插件目录路径）。
3. 安装后启用，刷新页面，在任意对话顶部点击「MilkyFrog」。

### 方式二：用 dsh CLI 安装

```bash
# 从 npm 安装源按包名安装（最简单）
dsh plugin --profile web add milkyfrog-remotion

# 直接从 GitHub 仓库安装（跟踪默认分支最新代码）
dsh plugin --profile web add github:BFAY-debug/milkyfrog-remotion

# 桌面版：先完全退出 DSH，再用应用自带的 CLI
dsh plugin --profile desktop add milkyfrog-remotion
```

也可以安装 GitHub Release 里的打包产物：

```bash
dsh plugin --profile web add https://github.com/BFAY-debug/milkyfrog-remotion/releases/download/v0.1.0/milkyfrog-remotion-0.1.0.tgz
```

按包名安装走本机配置的 npm 安装源，国内镜像（npmmirror）同步新版本通常需要几分钟到几小时，没同步前请改用 GitHub 地址或 `.tgz` 直链（这两者需要本机能直接访问 GitHub）。升级用 `dsh plugin --profile <profile> update milkyfrog-remotion`，卸载用 `dsh plugin --profile <profile> remove milkyfrog-remotion`。

### 方式三：让 Agent 帮你安装

在 DSH 对话里直接粘贴：

```text
请把 GitHub 插件 https://github.com/BFAY-debug/milkyfrog-remotion 安装到当前 DSH profile 并启用，装完告诉我怎么打开。
```

### 兼容性

- 已验证：DSH `0.2.2-rc.5`（Electron 44.7.0，内置 Node 24.21.0）；插件无构建步骤、无额外运行时依赖。
- 插件只声明 `@deepseek-ai/*` 为 peer 依赖，由 DSH 运行时提供。
- DSH 升级后如果全屏布局或标签图标失效，请先升级插件；实现细节见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#全屏布局与宿主结构依赖)。

## 快速开始

1. 在对话里让 Agent 新建一个 Remotion 项目（或打开已有项目）：*「用 Remotion 做一个 5 秒的标题动画，深色背景，标题从下方淡入」*。
2. 点击对话顶部的「MilkyFrog」，绑定项目目录；新项目会自动绑定。
3. 在「画幅」页签选择比例与分辨率，或用模板中心新建工程。
4. 修改代码后预览自动重建；点「渲染当前帧」检查构图，或直接在对话里说 *「标题再大一点，背景换成蓝色」*。
5. 满意后到「审查 → 确认并导出成片」，核对画幅、帧率和时长后导出。
6. 成片与单帧出现在「审查 → 渲染历史」，可直接下载；文件在项目的 `out/studio/` 下。

### Agent 工具与技能


| 名称                      | 类型 | 作用                                                                                        |
| --------------------------- | ------ | --------------------------------------------------------------------------------------------- |
| `remotion_render_frame`   | 工具 | 渲染某一帧为 PNG，几秒内返回，用于低成本检查画面                                            |
| `remotion_render_video`   | 工具 | 渲染成片 MP4，需先在「审查」页签确认导出                                                    |
| `dsh-remotion-workbench`  | 技能 | 工作流：改代码 → 实时预览 → 单帧确认 → 成片导出                                          |
| `remotion-best-practices` | 技能 | Remotion 写法规则，整理自官方 [remotion-dev/skills](https://github.com/remotion-dev/skills) |
| `procedural-audio` | 技能 | 用代码合成配乐与音效、让画面卡在拍点上的方法 |

### 快捷键（面板获得焦点时）


| 按键            | 作用               |
| ----------------- | -------------------- |
| `空格`          | 播放 / 暂停        |
| `←` / `→`     | 上一帧 / 下一帧    |
| `J` / `K` / `L` | 后退 / 暂停 / 前进 |
| `Esc`           | 关闭当前弹窗       |

## 权限与数据

- 除用户提示词外，插件只读写你选择的 Remotion 项目目录：源码、`public/` 素材、`out/studio` 输出和项目内临时目录 `.milkyfrog-remotion-tmp`。
- 目录选择接口只列出目录名称，不读取文件内容。
- 所有 HTTP 路由先经过 DSH 的请求信任校验；预览 iframe 的静态资源使用按预览版本签发的临时 token。
- 最近项目记录保存在当前浏览器的 `localStorage`，不上传。
- 用户提示词保存在 DSH 用户目录下的 `milkyfrog-remotion/prompts/`（Windows 为 `%USERPROFILE%\.dsh\milkyfrog-remotion\prompts\`），升级不会覆盖。
- 不收集遥测数据。

## 安全说明

预览运行在 `sandbox="allow-scripts"` 的 opaque-origin iframe 中，但项目的 bundle 代码仍会在该 iframe 里执行。请只打开可信的 Remotion 项目；不要在不可信项目中放置读取本地敏感信息或向外发送数据的代码。

## 常见问题

**预览提示 `Remotion CLI not installed`？**
说明这个项目目录还没有装过依赖。用面板新建的项目会在后台自动执行 `npm install`（首次约 1–3 分钟，装完自动开始编译预览，期间可取消）；打开已有项目时若缺依赖，预览区会出现「安装依赖」按钮，点一下即可，或者自己在项目目录执行 `npm install`。安装走本机的 npm 配置（镜像、代理照常生效），使用 `--ignore-scripts`，不会执行第三方包的安装脚本；需要本机装有 Node.js / npm。

**首次预览为什么要等几秒？**
第一次需要用 `@remotion/bundler` 打包整个项目，之后按源码指纹增量编译；导出视频在后台任务中进行，面板可以继续操作。

**渲染历史里的文件在哪？**
都在项目的 `out/studio/` 下：单帧 `frame-*.png`、成片 `video-*.mp4`；插件只保留最近 30 个输出文件。

**Agent 会不会自己渲染整片？**
不会。整片渲染必须先由你在「审查」页点「确认导出」，面板按钮和 Agent 工具都绕不过这道检查；确认绑定你审查过的那份代码，改代码、发微调或切换项目后自动失效，需要重新确认。

**商用需要注意什么？**
本插件是 MIT 许可；Remotion 及其 `@remotion/*` 包按各自的许可证发布，公司或团队使用 Remotion 时请查阅 [Remotion License](https://www.remotion.dev/docs/license)。

## 开发与验证

```bash
npm install            # 只装 devDependency typescript，供单测使用
npm test               # 发布清单测试 + 场景大纲解析器单测
npm run test:clean-profile   # 在临时 DSH_HOME 中安装打包产物到干净 profile（需要 dsh、pnpm 在 PATH）
```

- `node --check index.js && node --check client.js` 做语法检查；`npm pack --dry-run` 查看发布清单。
- 没有构建步骤：改完 `index.js`（Host）或 `client.js`（面板）后在 Plugins 页重载插件，再刷新页面。
- 架构、HTTP 路由与扩展点见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) 和 [docs/EXTENSIBILITY.md](docs/EXTENSIBILITY.md)；项目定位与边界见 [docs/PROJECT-INTRODUCTION.md](docs/PROJECT-INTRODUCTION.md)。

## 相关项目

- [DeepSeek Harness](https://www.npmjs.com/package/@deepseek-ai/dsh) — 本插件的宿主。
- [Remotion](https://www.remotion.dev/) — 用 React 写视频；内置写法规则整理自其官方 [remotion-dev/skills](https://github.com/remotion-dev/skills)。

## 反馈

问题与建议请提 [GitHub Issues](https://github.com/BFAY-debug/milkyfrog-remotion/issues)。提交 PR 前请先跑 `npm test`。

## License

[MIT](LICENSE)。内置的 `skills/remotion-best-practices/` 规则整理自 Remotion 官方 [remotion-dev/skills](https://github.com/remotion-dev/skills)（来源、版本与改动见该目录下的 `NOTICE.md`）；Remotion 及其 `@remotion/*` 包按各自许可证发布，与本插件的 MIT 许可无关。
