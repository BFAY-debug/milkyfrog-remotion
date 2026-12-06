# MilkyFrog-Remotion 项目介绍

> 版本：0.1.0（`package.json`）  
> bundle id：`milkyfrog-remotion`

## 1. 一句话定义

MilkyFrog-Remotion 是 DeepSeek Harness（DSH）的 Remotion 视频工作台插件：把「用 React 代码做视频」的 Remotion 工程接进对话主区域，agent 负责写代码和改代码，用户在工作台里实时预览、逐帧检查、调整画幅与场景，最后导出成片。

## 2. 用户实际能做什么

### 2.1 从零开始

1. 在 DSH 对话里让 agent 创建 Remotion 项目，或在「MilkyFrog → 项目」里用内置模板新建：
   - 脉冲标题（横屏 1920×1080，随配乐卡点）
   - 竖版社交卡片（竖屏 1080×1920）
   - 产品发布（横屏 1920×1080）
   - 三维场景（横屏 1920×1080，Three.js 光柱阵列）
2. 在「画幅」页签选择比例与分辨率，或直接输入宽高。
3. agent 修改代码后，工作台自动编译并刷新实时预览。

### 2.2 制作过程

- **实时预览**：浏览器内真实 Remotion 渲染，播放 / 暂停 / 拖动时间轴 / 逐帧查看。
- **程序化配乐**：脉冲标题 / 三维场景工程自带零依赖合成脚本与乐谱 `src/score.json`，改乐谱即改音乐，预览自动重新生成；画面按拍点起伏，转场与字幕落在拍线上。
- **自然语言微调**：右侧输入一句话，发送给当前 agent；agent 改代码，预览自动重建。
- **提示词体系**：29 条常用指令按 5 组折叠展示；7 篇内置提示词文档可搜索、预览、填入；支持导入本地 `.md` / `.txt`，可永久保存到用户数据目录，也可仅本次使用。
- **画幅与属性**：比例（16:9 / 9:16 / 1:1 / 4:5）与分辨率（720P / 1080P / 2K）分开选择；属性面板可改 Composition 的宽、高、帧率、总帧数，帧率支持 24/25/30/50/60 快捷选择或 1–120 自定义。
- **场景与时间轴**：解析组件中的 `<Sequence>` / `<Track>` / `TransitionSeries` 场景，点击场景跳到对应帧；可修改场景起始帧和持续帧，写回源码并记录为可回滚变更。
- **素材库**：上传、预览、复制路径、删除项目 `public/` 下的素材，单文件上限 20 MB。
- **中英双语**：面板文案跟随 DSH 语言设置。

### 2.3 检查与交付

- **单帧检查**：「渲染当前帧」快速生成 PNG，只渲染一帧，适合调构图。
- **成片导出**：审查页先确认画幅、帧率、时长，再点「确认并导出成片」；未确认时视频渲染会被拒绝。
- **渲染队列**：渲染中再次点击会自动排队，当前任务结束后按序执行；刷新页面后队列恢复。
- **渲染历史**：`out/studio` 下的图片和视频集中列出，可下载。
- **变更审查**：每次代码修改记录 before/after 与行级 Diff，可逐条回滚；代码变化会自动撤销导出批准。
- **错误诊断**：查看 Host / 预览状态、最近错误，复制诊断信息、一键重新编译。

## 3. 技术架构

```
用户自然语言 / 工作台操作
        │
        ├─ 面板「自然语言微调」
        │      └─ POST /api/milkyfrog-remotion/followup → agent.followup()
        │
        ├─ agent 工具
        │      ├─ remotion_render_frame
        │      └─ remotion_render_video
        │
        └─ 工作台 HTTP API
               ├─ /state 轮询源码指纹
               ├─ @remotion/bundler 增量编译
               ├─ 沙箱 iframe 实时预览
               └─ Remotion CLI 单帧/成片导出
```

- **Host 层** `index.js`：注册 agent 工具、HTTP 路由、每个会话的 desk 状态、项目锁、预览编译、CLI 渲染、模板 / 素材 / 历史 / 提示词数据服务，并通过 `skills` provider 把内置技能注册进会话技能目录。
- **Browser 层** `client.js`：注册 `conversation.view` 的「MilkyFrog」标签；全屏工作台 UI、状态轮询、画布 / 场景 / 素材 / 审查页签。
- **预览安全**：项目 bundle 在 `sandbox="allow-scripts"` 的 opaque-origin iframe 中执行；预览静态资源使用按构建生成的一次性 token。
- **状态隔离**：每个 `sessionId` 一份 desk；项目锁带引用计数与 2 小时 TTL。

完整路由、数据目录与扩展约定见 `ARCHITECTURE.md` 与 `EXTENSIBILITY.md`。

## 4. 已验证的环境

- DSH `0.2.2-rc.5` / Electron `44.7.0`（内置 Node `24.21.0`）
- `npm test`：发布清单测试 + 场景大纲解析器单测（15 个用例）
- 真实 Remotion 工程上的 API 回归：预览就绪、单帧秒级出图、成片导出、无效项目显式报错、并发渲染互斥

## 5. 明确边界与非目标

- **不是 AI 生成视频模型**：不生成画面、不生成素材；素材和代码由用户 / agent 提供，它负责 Remotion 工程的工作流。
- **不是独立视频剪辑器**：时间轴编辑只针对场景节点（`Sequence` / Track 子元素 / TransitionSeries 场景）的 `from` / `durationInFrames`，不是任意属性关键帧编辑器；编辑器显示绝对帧，写回时按父级起点换算成相对帧。
- **不是云端渲染服务**：渲染在本机 DSH 进程内完成，受本机性能和项目依赖影响。
- **依赖安装走本机 npm**：面板创建的工程会自动在后台执行 `npm install`，打开的已有工程缺依赖时提供「安装依赖」按钮；插件本身不解析依赖树，需要本机装有 Node.js / npm，网络不可达时给出手动命令。
- **预览项目需可信**：沙箱 iframe 仍会执行项目 bundle 代码；只打开可信工程。
- **元数据解析有边界**：`metaOf` 通过正则读取 `<Composition>` 字面量 / 简单常量，复杂表达式、`calculateMetadata`、跨文件常量可能识别不到；场景大纲要求 `from` / `durationInFrames` 写在 JSX 节点上（字面量、常量或 `N * fps` 表达式），否则该场景时长显示为未知。
- **DSH 版本耦合**：全屏与标签图标依赖宿主现有结构（`data-conversation-composer-overlay` 标记 + `[data-conversation-scroll]` / `[data-composer-seat]` / `[data-conversation-tabs]` 属性名），不新增宿主契约；DSH 升级若改动这些名字，全屏布局或标签图标可能失效。
