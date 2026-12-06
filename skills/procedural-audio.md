---
name: procedural-audio
description: 用代码合成配乐与音效，并让画面卡在拍点上。没有音频素材却需要背景乐或音效、要做卡点转场、或要修改项目里的 src/score.json 与 scripts/make-audio.mjs 时加载。只回答「声音怎么用代码生成、画面怎么对齐节拍」；建项目、预览、出帧、出片一律走 dsh-remotion-workbench 的工作台流程。
---

# 程序化音频与卡点

「脉冲标题」「三维场景」两个模板自带一套零依赖的音频工具：`scripts/make-audio.mjs`（合成器）+ `src/score.json`（乐谱）+ `src/beats.ts`（节拍换算）。其它项目把这三个文件拷进去即可使用。

## 何时用，何时不适用

- 适合：背景乐铺底、电子风格配乐、鼓点节奏、点击/弹出/冲击/呼啸这类音效、按拍点切换的画面。
- 不适合：人声旁白与歌声（需要外部 TTS / 人声模型）、真实乐器录音、采样素材拼接。这类需求请让用户提供音频文件，放到 `public/` 后用 `<Audio>` 引用。
- 原则：能用代码合成就不去找素材；合成出来的声音是「电子味」的，选音色时按电子乐、氛围乐、8-bit、Lo-fi 这类风格来设计。

## 文件与自动同步

| 文件 | 作用 |
| --- | --- |
| `scripts/make-audio.mjs` | 合成器 + 乐谱渲染器。零依赖，`node scripts/make-audio.mjs` 读取 `src/score.json`，写出 `public/bgm.wav`，最后打印一行 JSON（`bpm`、`beats`、`seconds`、`bytes`）。`npm run audio` 是同一个命令。 |
| `src/score.json` | 乐谱：BPM、小节数、和弦进行、琶音、鼓型。改它就是在改音乐。 |
| `src/beats.ts` | 把 `score.json` 里的 BPM / 拍数换算成帧，画面用它卡点。 |
| `public/bgm.wav` | 生成物。**不要手改**。 |

工作台会在三种时机自动重新生成 `public/bgm.wav`：编译实时预览前、出帧 / 出片前、用模板新建项目后。触发条件是 `scripts/make-audio.mjs` 或 `src/score.json` 比 `public/bgm.wav` 新。所以改完乐谱直接刷新预览就能听到新配乐，面板顶部会显示 `♪ 120 BPM · 8.3s`。

脚本运行失败（通常是 `score.json` 写错）不会阻断预览，日志里会出现 `✖ 配乐脚本运行失败：<原因>`，改对后下一次预览会重试。

## score.json 字段

所有字段都可省略，省略时用默认值。

| 字段 | 取值 | 说明 |
| --- | --- | --- |
| `bpm` | 30–300 | 速度。默认 120。 |
| `bars` | 1–128 的整数 | 小节数，决定音乐长度：`小节数 × 每小节拍数 × 60 ÷ bpm` 秒，再加 0.25 s 尾音。 |
| `beatsPerBar` | 1–12 的整数 | 默认 4。3/4 拍写 3。 |
| `progression` | 和弦名数组 | 每小节一个和弦，循环使用。支持 `Am`、`F`、`Cmaj7`、`G7`、`Dm7`、`Em7b5`、`Asus2`、`Bsus4`、`C7sus4`、`F6`、`Gadd9`、`Bdim`、`Cdim7`、`Caug`。根音可带 `#` / `b`。 |
| `arp` | 音级名数组 | 琶音，按半拍步进循环。可选 `root` `3rd` `5th` `7th` `octave` `high` `9th`。 |
| `parts` | `{ "pad": true, "bass": true, "arp": true }` | 关掉某一层就写 `false`。 |
| `drums` | 鼓型对象或 `null` | `null` = 不要鼓。`kick` / `snare` / `hat` / `openHat` 各是一个 0/1 数组，按**每小节的半拍网格**循环补齐（4 拍 = 8 个位置，第 1 拍是下标 0）。`openHat` 默认全 0。 |

默认乐谱（4 小节 Am–F–C–G，120 BPM，流行鼓型）：

```json
{ "bpm": 120, "bars": 4, "beatsPerBar": 4, "progression": ["Am", "F", "C", "G"],
  "arp": ["root", "5th", "octave", "3rd", "octave", "5th", "3rd", "5th"],
  "drums": { "kick": [1,0,0,0,1,0,0,0], "snare": [0,0,1,0,0,0,1,0], "hat": [1,1,1,1,1,1,1,1] } }
```

音高约定：pad 在 C3 八度，bass 低一个八度，arp 在 C5–C6。

## 画面怎么卡点

`src/beats.ts` 直接 import `score.json`，所以音乐和画面永远读同一份速度：

```tsx
import { Audio } from '@remotion/media';
import { getStaticFiles, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { BARS, BEATS_PER_BAR, barFrame, beatIndex, framesPerBeat } from './beats';

// 合成时长 = 小节数 × 每小节拍数 × 每拍帧数。120 BPM、30 fps 时每拍 15 帧。
const SECONDS_PER_BEAT = 60 / BPM;

const Scene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const beat = beatIndex(frame, fps);          // 当前是第几拍
  const local = frame - beat * framesPerBeat(fps); // 拍内已经过去的帧数
  const onBeat = spring({ frame: local, fps, config: { damping: 11, stiffness: 170 } }); // 每拍回弹 0→1
  // bgm.wav 由脚本生成，首次预览前可能还不存在：先判断再引用。
  const hasBgm = getStaticFiles().some((file) => file.name === 'bgm.wav');
  return (
    <>
      {hasBgm ? <Audio src={staticFile('bgm.wav')} /> : null}
      <div style={{ transform: `scale(${1 + (1 - onBeat) * 0.05})` }}>标题</div>
    </>
  );
};
```

- 拍点换算公式：第 n 拍 = `n × fps × 60 ÷ bpm` 帧。`beatFrame(beat, fps)`、`barFrame(bar, fps)` 现成可用。
- `durationInFrames` 写成 `BARS * BEATS_PER_BAR * framesPerBeat(30)`，画面和音乐同时结束；字幕进出放在小节线上（`barFrame(BARS - 2)`），转场放在拍线上。
- 卡点画面统一用「拍内回弹」：`spring` 从拍点起算，缩放 1.05 → 1、发光 +0.25 → 0、镜头轻推。幅度要小，一拍一次，不要每帧都动。
- 换 BPM 只改 `score.json` 一处；画面不用动。

## 合成 API（`make-audio.mjs` 的导出）

需要自己的音效文件时，`import` 这些函数，不要复制代码。`renderTimeline(seconds, build)` 给你一条时间线，`build(bus)` 里按秒排事件，最后 `writeWav(path, timeline)`。

| 函数 | 关键参数 | 听感 |
| --- | --- | --- |
| `tone(bus, { freq, start, dur, wave, gain, attack, decay, sustain, release, glideTo, sweep, lowpass, pan })` | `wave`: `sine` `triangle` `saw` `square` | 单个持续音，带 ADSR；`glideTo` 做滑音。 |
| `noise(bus, { start, dur, gain, highpass, lowpass, decay, pan })` | 滤波 | 白噪声：风声、水声、镲片底。 |
| `sweep(bus, { start, dur, from, to, q, gain })` | 共振带通 | 「嗖」的扫频。 |
| `kick` / `snare` / `hat({ open })` | `start`, `gain` | 鼓组。 |
| `pluck(bus, { freq, start, dur, damping })` | Karplus-Strong | 拨弦、八音盒。 |
| `pad(bus, { freqs, start, dur, lowpass })` | 失谐锯齿波 | 铺底和弦。 |
| `bass(bus, { freq, start, dur })` | 方波低通 | 低音。 |
| `riser` / `whoosh` / `impact` | `start`, `dur`, `gain` | 上升音、呼啸、冲击重音。 |
| `noteToFreq('A4')` | | 音名转频率。 |

自定义音效示例（写到 `scripts/make-sfx.mjs`，然后自己运行一次 `node scripts/make-sfx.mjs`；这类额外文件不会自动重新生成）：

```js
import { fileURLToPath } from 'node:url';
import { renderTimeline, impact, whoosh, writeWav } from './make-audio.mjs';

const timeline = renderTimeline(2, (bus) => {
  impact(bus, { start: 0 });
  whoosh(bus, { start: 0.9, dur: 0.45 });
});
writeWav(fileURLToPath(new URL('../public/impact.wav', import.meta.url)), timeline);
```

画面里在需要的帧上引用：`<Audio src={staticFile('impact.wav')} />`（放在 `<Sequence from={beatFrame(8, fps)}>` 里，音效就落在那一拍）。

## 约束

- 立体声 44.1 kHz、16 位 PCM，约 176 KB/s：60 秒 ≈ 10 MB。长视频先用短乐谱试听，定稿再加长。
- 配乐与音效都是代码生成物：改乐谱、改脚本，不要手工替换 `public/bgm.wav`。
- `<Audio>` 来自 `@remotion/media`，不是 `remotion` 包；引用前用 `getStaticFiles()` 判断文件存在，避免首次预览报「找不到文件」。
- 不要引入其它音频依赖（如 Web Audio 实时节点）：Remotion 渲染时没有实时音频上下文，一切都要落到 WAV 文件。
- 工作台沙箱里运行 `node` 脚本可能被拦截；被拦截时改好 `score.json` 即可，工作台会在预览 / 出帧前自动运行脚本。
