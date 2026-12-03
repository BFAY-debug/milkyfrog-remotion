# NOTICE — 第三方内容声明

本目录（`skills/remotion-best-practices/`）中除 `SKILL.md` 与本文件外，所有 Markdown 文件均来自
Remotion 官方技能仓库 [remotion-dev/skills](https://github.com/remotion-dev/skills)，
commit `10b5cd071dbddba63e0cf14f651a0dea529eae53`（对应 Remotion 4.0.548，2026-11-30）。

## 收录范围与改动

收录了该仓库「写法」部分的四个子包，其余（建项目、Studio、命令行渲染、升级、Elements、SaaS、许可、地图）未收录：

| 子包 | 本目录位置 | 改动 |
|---|---|---|
| `remotion-best-practices/remotion-markup` | `remotion-markup/` | 删除 `remotion-maps/`、`agents/`、`assets/`；`REFERENCE.md` 中 3 处指向未收录子包的链接改为说明文字 |
| `remotion-best-practices/remotion-captions` | `remotion-captions/` | 删除 `agents/`、`assets/` |
| `remotion-best-practices/remotion-multimedia` | `remotion-multimedia/` | 删除 `agents/`、`assets/` |
| `remotion-best-practices/remotion-interactivity` | `remotion-interactivity/` | 删除 `agents/`、`assets/` |

`SKILL.md` 由 MilkyFrog-Remotion 编写，仅做路由与流程衔接。

## 许可

- `remotion-dev/skills` 仓库由 Remotion 团队维护，仓库本身未附带独立的 LICENSE 文件；其内容由 Remotion 主仓库
  [remotion-dev/remotion](https://github.com/remotion-dev/remotion) 的 `packages/skills` 同步生成，主仓库根目录采用 MIT 许可
  （`packages/company` 除外）。Remotion 及 `@remotion/*` npm 包适用其自身许可（`remotion` 核心包为 "SEE LICENSE IN LICENSE.md"），
  与本插件的 MIT 许可无关；使用 Remotion 本身请阅读 https://www.remotion.dev/docs/license 。
- 本插件的其它代码与文档采用 MIT 许可，见仓库根目录 `LICENSE`。

## 更新方式

重新下载上游仓库对应 commit 的 `skills/` 目录，按上表范围复制子包、删除 `agents/`、`assets/`、`remotion-maps/`，
修正 `remotion-markup/REFERENCE.md` 中的三处链接，然后同步 `SKILL.md` 与 `NOTICE.md` 中的 commit 号与版本号。
