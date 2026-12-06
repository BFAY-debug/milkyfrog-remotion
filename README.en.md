<div align="center">

# MilkyFrog-Remotion

**A Remotion video workbench for DeepSeek Harness: describe what you want, the agent writes the code, and every frame stays visible and under your control**

**[简体中文](README.md)** · English

> MilkyFrog-Remotion is a community-maintained DSH plugin, not affiliated with DeepSeek AI or the Remotion team.

<img src="docs/preview.jpg" alt="MilkyFrog-Remotion workbench screenshot: live preview, canvas settings and the feature tabs on the right">

</div>

Agents can write Remotion code, but you cannot see what they changed or step in halfway, and today's "AI makes video" is either a slot-machine generative model or hand-written code. This plugin takes a third path: **you describe what you want, the agent writes code inside the conversation, and the picture is deterministic, editable React — every frame visible and under your control.**

## Features

- **A workbench inside the conversation**: opens as the **MilkyFrog** tab in the main conversation area and takes the full column; the agent writes and edits composition code while you review, fine-tune and export.
- **Live preview**: the host bundles the project with its own `@remotion/bundler`; play, pause and seek frame by frame in the browser, rebuilt automatically after every code change.
- **Stills and final video**: `remotion_render_frame` returns a PNG in seconds to check a composition, `remotion_render_video` exports the MP4; agent tools and panel buttons share one rendering pipeline.
- **Projects and templates**: folder picker, recent projects and a template center (pulse title / vertical social card / product reveal / 3D scene) that creates a ready-to-run Remotion project in one click, then installs its dependencies (`npm install`) and pre-downloads the render browser in the background — the preview starts automatically once that finishes.
- **Procedural music and beat sync**: sound without audio assets — a zero-dependency script synthesizes a score and sound effects from `score.json`, the picture pulses on the beat, and editing the score regenerates the music on the next preview.
- **Creative controls**: aspect-ratio and resolution presets, composition switcher, natural-language fine-tuning and a prompt library (built-in presets plus your own saved prompts).
- **Scenes and assets**: scene outline (`Sequence` / `Track` / `TransitionSeries`), timeline, keyframe timing editor and asset upload / preview / delete.
- **Review and rollback**: change history, line-level diff, per-change rollback, render history and export confirmation.
- **Built-in Remotion best practices**: the official rules (animation, multi-scene structure, transitions, fonts, audio/video, captions, effects…) are registered straight into the agent's skill catalog and consulted before writing code.
- **Bilingual UI (中文 / English)**: follows the DSH language setting; host-side messages and errors are translated as well.

## Design principles

- **Code is the video**: frames are React components, not model samples; one prompt change equals a few lines of code, and the same description always yields the same result.
- **Visible all the way**: every code change rebuilds the preview within seconds; the agent never edits blind and you never discover a wrong direction at the very end.
- **Two gates before a final render**: a full video render only happens after you click **Confirm export** — neither the panel nor the agent can skip it; the approval is bound to the exact code you reviewed and expires on any code change, fine-tune or project switch, so you can never export a version you have not seen.
- **Stills first, video last**: check compositions with **Render frame** in seconds; the minutes-long final render only runs after approval.
- **Every change is undoable**: change history with line-level diffs and per-change rollback; a snapshot is taken before reverting, so source files are never lost.
- **Official best practices built in**: the agent consults the Remotion rules (animation, transitions, fonts, captions…) before writing code, so it avoids known pitfalls.

## Good fit / not a fit

| Good fit | Not a fit |
| --- | --- |
| Intros and outros, product launch clips, vertical social cards, data animations, explainer videos with captions and transitions | Generative, slot-machine-style real footage (use a video generation model) |
| Any video that can be described in code | Fine-cutting existing footage (use a video editor) |

## Installation

You need a working DeepSeek Harness installation (Web or Desktop). Pick one of the three ways below.

### Option 1: install from the DSH UI (recommended)

1. Open **Plugins → Add plugin → install a third-party plugin**.
2. Enter the package name `milkyfrog-remotion` (published on npm), or the GitHub repository `https://github.com/BFAY-debug/milkyfrog-remotion` (or the plugin folder path for local development).
3. Enable the plugin, refresh the page and click **MilkyFrog** at the top of any conversation.

### Option 2: install with the dsh CLI

```bash
# From the configured npm registry, by package name (simplest)
dsh plugin --profile web add milkyfrog-remotion

# Straight from the GitHub repository (tracks the latest commit on the default branch)
dsh plugin --profile web add github:BFAY-debug/milkyfrog-remotion

# Desktop: fully quit DSH first, then use the CLI bundled with the app
dsh plugin --profile desktop add milkyfrog-remotion
```

Or install the tarball attached to a GitHub Release:

```bash
dsh plugin --profile web add https://github.com/BFAY-debug/milkyfrog-remotion/releases/download/v0.1.0/milkyfrog-remotion-0.1.0.tgz
```

Installing by package name uses the npm registry configured on the machine; mirrors such as npmmirror usually pick up a new version within minutes to a few hours. Until a mirror has synced, use the GitHub URL or the `.tgz` link instead (both need direct access to GitHub). To upgrade, run `dsh plugin --profile <profile> update milkyfrog-remotion`; to uninstall, run `dsh plugin --profile <profile> remove milkyfrog-remotion`.

### Option 3: let the agent install it

Paste this into a DSH conversation:

```text
Please install the GitHub plugin https://github.com/BFAY-debug/milkyfrog-remotion into the current DSH profile, enable it, and tell me how to open it.
```

### Compatibility

- Verified on DSH `0.2.2-rc.5` (Electron 44.7.0, bundled Node 24.21.0); the plugin has no build step and no extra runtime dependencies.
- `@deepseek-ai/*` packages are declared as peer dependencies and provided by the DSH runtime.
- If the full-column layout or the tab icon stops working after a DSH upgrade, update the plugin first; implementation notes live in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#全屏布局与宿主结构依赖) (Chinese).

## Quick start

1. Ask the agent to create a Remotion project (or open an existing one): *"Make a 5-second title animation with Remotion, dark background, title fading in from below."*
2. Click **MilkyFrog** at the top of the conversation and bind the project folder; new projects are bound automatically.
3. Pick an aspect ratio and resolution in the **Canvas** tab, or create a project from the template center.
4. The preview rebuilds after every code change; click **Render frame** to check the composition, or simply say *"Make the title bigger and the background blue."*
5. When you are happy, go to **Review → Confirm export**, check the format, frame rate and duration, then export.
6. Stills and videos show up in **Review → Render history** and can be downloaded; files live under the project's `out/studio/`.

### Agent tools and skills

| Name | Kind | Purpose |
| --- | --- | --- |
| `remotion_render_frame` | tool | Render one frame to PNG in seconds for a cheap visual check |
| `remotion_render_video` | tool | Render the MP4; requires the export approval on the **Review** tab |
| `dsh-remotion-workbench` | skill | The workflow: edit code → live preview → still check → final export |
| `remotion-best-practices` | skill | Remotion markup rules, curated from the official [remotion-dev/skills](https://github.com/remotion-dev/skills) |
| `procedural-audio` | skill | Synthesizing music and SFX in code and cutting the picture on the beat |

### Keyboard shortcuts (while the panel has focus)

| Key | Action |
| --- | --- |
| `Space` | Play / pause |
| `←` / `→` | Previous / next frame |
| `J` / `K` / `L` | Back / pause / forward |
| `Esc` | Close the current dialog |

## Permissions and data

- Apart from your own prompts, the plugin only reads and writes the Remotion project folder you pick: source files, `public/` assets, `out/studio` outputs and the in-project temp folder `.milkyfrog-remotion-tmp`.
- The folder browser only lists directory names; it never reads file contents.
- Every HTTP route passes DSH's request trust check first; preview iframe assets use a temporary token issued per preview build.
- Recent projects are stored in the browser's `localStorage` and never uploaded.
- Your prompts are stored under `milkyfrog-remotion/prompts/` in the DSH home directory (`%USERPROFILE%\.dsh\milkyfrog-remotion\prompts\` on Windows) and survive upgrades.
- No telemetry.

## Security note

The preview runs in an opaque-origin iframe with `sandbox="allow-scripts"`, but the project's bundle code does execute inside that iframe. Only open Remotion projects you trust, and never put code that reads sensitive local data or sends it outward into an untrusted project.

## FAQ

**The preview says `Remotion CLI not installed`.**
The project folder has no dependencies installed yet. Projects created from the panel run `npm install` automatically in the background (1–3 minutes the first time; the preview builds as soon as it finishes, and you can cancel). When you open an existing project without dependencies, the preview area shows an **Install dependencies** button — click it, or run `npm install` inside the project yourself. The install uses your local npm configuration (mirrors and proxies apply) with `--ignore-scripts`, so no third-party install scripts run; Node.js / npm must be installed on the machine.

**Why does the first preview take a few seconds?**
The first build bundles the whole project with `@remotion/bundler`; later builds are incremental by source fingerprint. Video exports run as background jobs, so the panel stays usable.

**Where are the rendered files?**
Under the project's `out/studio/`: stills `frame-*.png`, videos `video-*.mp4`; the plugin keeps the 30 most recent output files.

**Can the agent render the full video on its own?**
No. A full render requires you to click **Confirm export** on the **Review** tab first; neither the panel button nor the agent tool can bypass that check. The approval is bound to the exact code you reviewed and expires automatically after any code change, fine-tune or project switch.

**What about commercial use?**
The plugin is MIT licensed. Remotion and its `@remotion/*` packages ship under their own licenses; check the [Remotion License](https://www.remotion.dev/docs/license) for company or team use.

## Development and verification

```bash
npm install                   # only the typescript devDependency, used by the unit test
npm test                      # manifest test + scene-outline parser unit test
npm run test:clean-profile    # install the packed tarball into a clean profile in a temporary DSH_HOME (needs dsh and pnpm on PATH)
```

- `node --check index.js && node --check client.js` for a syntax check; `npm pack --dry-run` to preview the published file list.
- There is no build step: after editing `index.js` (host) or `client.js` (panel), reload the plugin on the Plugins page and refresh the browser.
- Architecture, HTTP routes and extension points: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/EXTENSIBILITY.md](docs/EXTENSIBILITY.md); positioning and non-goals: [docs/PROJECT-INTRODUCTION.md](docs/PROJECT-INTRODUCTION.md) (Chinese).

## Related projects

- [DeepSeek Harness](https://www.npmjs.com/package/@deepseek-ai/dsh) — the host this plugin runs in.
- [Remotion](https://www.remotion.dev/) — write videos in React; the built-in rules are curated from the official [remotion-dev/skills](https://github.com/remotion-dev/skills).

## Feedback

Please report problems and ideas in [GitHub Issues](https://github.com/BFAY-debug/milkyfrog-remotion/issues). Run `npm test` before opening a PR.

## License

[MIT](LICENSE). The bundled `skills/remotion-best-practices/` rules are curated from the official [remotion-dev/skills](https://github.com/remotion-dev/skills) (source, version and changes are documented in `NOTICE.md` inside that folder); Remotion and its `@remotion/*` packages ship under their own licenses, unrelated to this plugin's MIT license.
