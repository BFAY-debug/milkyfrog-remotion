# MilkyFrog-Remotion 可扩展性约定

本文件记录与插件升级、用户数据和模板生态相关的稳定约定。

## 1. 用户数据目录

插件不把用户数据写进安装目录，避免升级覆盖。

Windows:

```text
%USERPROFILE%\.dsh\milkyfrog-remotion\
  settings.json          # schemaVersion / createdAt / updatedAt
  prompts\               # 用户永久提示词，.md / .txt
```

其他平台使用 DSH 用户目录下的 `milkyfrog-remotion/`。`DSH_HOME` 环境变量存在时优先使用它。

## 2. 提示词

- 内置提示词位于插件包 `prompts/`，只读，随插件版本发布。
- 用户提示词位于用户数据目录 `prompts/`，可增删，升级不覆盖。
- `GET /api/milkyfrog-remotion/prompts` 合并两类文档，返回 `source: 'builtin' | 'user'`。
- `POST /api/milkyfrog-remotion/prompts/import` 接收 `{ filename, content }`，文件名只允许 `.md` / `.txt`，内容上限 512 KB。
- `POST /api/milkyfrog-remotion/prompts/delete` 只允许删除 `source: 'user'` 的文档。

## 3. 项目清单

模板创建的项目根目录包含 `milkyfrog.project.json`：

```json
{
  "schemaVersion": 1,
  "product": "MilkyFrog-Remotion",
  "name": "my-video",
  "templateId": "pulse-title",
  "createdAt": "2026-11-30T00:00:00.000Z",
  "entryPoint": "src/index.ts",
  "compositionId": "pulse-title",
  "video": { "width": 1920, "height": 1080, "fps": 30, "durationInFrames": 150 }
}
```

后续模板版本、提示词包引用和渲染预设应写入该清单，而不是散落在 UI 本地状态。

## 4. 模板包（规划）

建议模板包格式：

```text
my-template/
  template.json          # id/name/version/description/preview/video 参数
  src/
  public/
```

`template.json` 必须包含 `schemaVersion`；模板升级不得覆盖用户项目，只影响新建项目。

## 5. API 版本

当前 API 前缀为 `/api/milkyfrog-remotion`，属于 v1 语义。`GET /api/milkyfrog-remotion/capabilities` 返回：

```json
{ "ok": true, "product": "MilkyFrog-Remotion", "version": "0.1.0", "apiVersion": "v1", "schemaVersion": 1, "features": ["preview", "render", "templates", "assets", "history", "outline", "timeline", "prompts", "project-manifest"] }
```

后续破坏性变更应增加 `/api/milkyfrog-remotion/v2`，并让 `/api/milkyfrog-remotion` 保持兼容至少一个发布周期。
