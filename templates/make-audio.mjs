#!/usr/bin/env node
/**
 * MilkyFrog-Remotion · 程序化配乐
 *
 * 零依赖：只用 Node 内置模块，把 src/score.json 合成为 16-bit 立体声 WAV。
 *
 *   node scripts/make-audio.mjs                    # → public/bgm.wav
 *   node scripts/make-audio.mjs public/impact.wav  # 指定输出文件（相对项目根目录）
 *
 * 画面通过 src/beats.ts 读取同一份 score.json。改 BPM、小节或和弦后重新运行本脚本，
 * 合成里用 <Audio src={staticFile('bgm.wav')} /> 引用，脉冲和转场就会落在新的拍点上。
 *
 * 本文件也可以当作音色库 import：kick / snare / hat / pluck / pad / bass / tone /
 * riser / whoosh / impact，配合 renderTimeline() 自己排一条时间线生成音效。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SAMPLE_RATE = 44100

const TAU = Math.PI * 2

/** 固定种子的随机数：同样的乐谱每次生成完全相同的音频。 */
const mulberry32 = (seed) => () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
let random = mulberry32(1)

/** 立体声总线：左右两条浮点采样，乐器按采样点往里叠加。 */
export class Bus {
  constructor(seconds) {
    this.length = Math.ceil(seconds * SAMPLE_RATE)
    this.left = new Float32Array(this.length)
    this.right = new Float32Array(this.length)
  }

  /** pan 取 -1（左）… 0（居中）… 1（右）。 */
  add(index, sample, pan = 0) {
    if (index < 0 || index >= this.length) return
    const angle = ((pan + 1) * Math.PI) / 4
    this.left[index] += sample * Math.cos(angle)
    this.right[index] += sample * Math.sin(angle)
  }
}

const WAVES = {
  sine: (phase) => Math.sin(TAU * phase),
  triangle: (phase) => 1 - 4 * Math.abs(phase - 0.5),
  saw: (phase) => 2 * (phase - 0.5),
  square: (phase) => (phase < 0.5 ? 1 : -1),
}

/** 振荡器音符，带 ADSR 包络。glideTo 是滑音目标频率（前 sweep 比例的时长内滑到位），lowpass 为低通截止频率（Hz，0 表示不滤波）。 */
export function tone(bus, {
  freq, start, dur, wave = 'sine', gain = 0.3, attack = 0.01, decay = 0.08, sustain = 0.7, release = 0.15,
  pan = 0, glideTo = null, sweep = 0.5, lowpass = 0, detune = 0,
}) {
  const first = Math.round(start * SAMPLE_RATE)
  const total = Math.round(dur * SAMPLE_RATE)
  const attackN = Math.max(1, Math.round(attack * SAMPLE_RATE))
  const decayN = Math.max(1, Math.round(decay * SAMPLE_RATE))
  const releaseN = Math.min(total, Math.max(1, Math.round(release * SAMPLE_RATE)))
  const holdN = Math.max(0, total - releaseN)
  const glideN = Math.max(1, Math.round(Math.min(1, Math.max(0, sweep)) * total))
  const lowpassK = lowpass > 0 ? 1 - Math.exp((-TAU * lowpass) / SAMPLE_RATE) : 1
  const base = freq * Math.pow(2, detune / 1200)
  const shape = WAVES[wave] ?? WAVES.sine
  let phase = 0
  let filtered = 0
  for (let i = 0; i < total; i += 1) {
    const hz = glideTo === null ? base : base + (glideTo - base) * (i < glideN ? i / glideN : 1)
    phase = (phase + hz / SAMPLE_RATE) % 1
    let level = i < attackN ? i / attackN : i < attackN + decayN ? 1 - ((i - attackN) / decayN) * (1 - sustain) : sustain
    if (i >= holdN) level *= (total - i) / releaseN
    filtered += lowpassK * (shape(phase) - filtered)
    bus.add(first + i, filtered * level * gain, pan)
  }
}

/** 噪声 burst。highpass / lowpass 是一阶滤波的截止频率（Hz，0 表示不滤波），decay 是音量的衰减时间常数（秒）。 */
export function noise(bus, { start, dur, gain = 0.3, highpass = 0, lowpass = 0, decay = 0.1, pan = 0, attack = 0.001 }) {
  const first = Math.round(start * SAMPLE_RATE)
  const total = Math.round(dur * SAMPLE_RATE)
  const attackN = Math.max(1, Math.round(attack * SAMPLE_RATE))
  const lowK = lowpass > 0 ? 1 - Math.exp((-TAU * lowpass) / SAMPLE_RATE) : 1
  const highK = highpass > 0 ? 1 - Math.exp((-TAU * highpass) / SAMPLE_RATE) : 0
  let low = 0
  let highState = 0
  for (let i = 0; i < total; i += 1) {
    const raw = random() * 2 - 1
    low += lowK * (raw - low)
    const passed = lowpass > 0 ? low : raw
    highState += highK * (passed - highState)
    const output = highpass > 0 ? passed - highState : passed
    const envelope = Math.exp(-i / (decay * SAMPLE_RATE)) * (i < attackN ? i / attackN : 1)
    bus.add(first + i, output * envelope * gain, pan)
  }
}

/** 带通噪声，截止频率按指数从 from 扫到 to：riser / whoosh 的核心。 */
export function sweep(bus, { start, dur, gain = 0.3, from = 300, to = 6000, q = 2.5, pan = 0, attack = 0.05, release = 0.08 }) {
  const first = Math.round(start * SAMPLE_RATE)
  const total = Math.round(dur * SAMPLE_RATE)
  const attackN = Math.max(1, Math.round(attack * SAMPLE_RATE))
  const releaseN = Math.min(total, Math.max(1, Math.round(release * SAMPLE_RATE)))
  let low = 0
  let band = 0
  for (let i = 0; i < total; i += 1) {
    const cutoff = from * Math.pow(to / from, i / total)
    const f = 2 * Math.sin((Math.PI * cutoff) / SAMPLE_RATE)
    const input = random() * 2 - 1
    low += f * band
    const high = input - low - band / q
    band += f * high
    let level = i < attackN ? i / attackN : 1
    if (i >= total - releaseN) level *= (total - i) / releaseN
    bus.add(first + i, band * level * gain, pan)
  }
}

/* ---------- 鼓组 ---------- */

/** 底鼓：音高从 high 滑到 low，再加一点点击感。 */
export function kick(bus, { start, gain = 0.9, high = 150, low = 46, pan = 0 }) {
  tone(bus, { freq: high, glideTo: low, sweep: 0.25, start, dur: 0.38, gain, attack: 0.001, decay: 0.16, sustain: 0.3, release: 0.1, pan })
  noise(bus, { start, dur: 0.004, gain: gain * 0.3, highpass: 2500 })
}

/** 军鼓：噪声为主，叠一点 185 Hz 的鼓皮音。 */
export function snare(bus, { start, gain = 0.5, pan = 0.05 }) {
  noise(bus, { start, dur: 0.2, gain, highpass: 1200, lowpass: 9000, decay: 0.06, pan })
  tone(bus, { freq: 185, start, dur: 0.09, gain: gain * 0.5, attack: 0.001, decay: 0.04, sustain: 0.2, release: 0.04, pan })
}

/** 踩镲：高通滤波的短噪声。open 为真时是开镲。 */
export function hat(bus, { start, gain = 0.16, open = false, pan = -0.2 }) {
  noise(bus, { start, dur: open ? 0.28 : 0.05, gain, highpass: 7000, decay: open ? 0.09 : 0.014, pan })
}

/* ---------- 旋律与和声 ---------- */

/** 拨弦：Karplus-Strong 物理建模。damping 越接近 1 延音越长。 */
export function pluck(bus, { freq, start, dur = 1.2, gain = 0.4, damping = 0.996, pan = 0 }) {
  const first = Math.round(start * SAMPLE_RATE)
  const total = Math.round(dur * SAMPLE_RATE)
  const size = Math.max(2, Math.round(SAMPLE_RATE / freq))
  const ring = new Float32Array(size)
  for (let i = 0; i < size; i += 1) ring[i] = random() * 2 - 1
  let index = 0
  for (let i = 0; i < total; i += 1) {
    const current = ring[index]
    ring[index] = ((current + ring[(index + 1) % size]) / 2) * damping
    index = (index + 1) % size
    bus.add(first + i, current * gain, pan)
  }
}

/** 铺底长音：几个音各自向左右失谐 ±6 音分，经过低通，慢起慢收。 */
export function pad(bus, { freqs, start, dur, gain = 0.2, lowpass = 1400 }) {
  const each = gain / Math.sqrt(freqs.length)
  for (const freq of freqs) {
    tone(bus, { freq, start, dur, wave: 'saw', gain: each * 0.5, attack: 0.25, decay: 0.1, sustain: 1, release: 0.45, lowpass, pan: -0.5, detune: -6 })
    tone(bus, { freq, start, dur, wave: 'saw', gain: each * 0.5, attack: 0.25, decay: 0.1, sustain: 1, release: 0.45, lowpass, pan: 0.5, detune: 6 })
  }
}

/** 贝斯：低八度单音，短促。 */
export function bass(bus, { freq, start, dur = 0.4, gain = 0.5, pan = 0 }) {
  tone(bus, { freq, start, dur, wave: 'square', gain, attack: 0.004, decay: 0.12, sustain: 0.6, release: 0.08, lowpass: 520, pan })
}

/* ---------- 转场音效 ---------- */

/** 上升音：从低到高的噪声扫频，音量渐强，适合接在重拍前。 */
export function riser(bus, { start, dur = 2, gain = 0.3, from = 300, to = 8000 }) {
  sweep(bus, { start, dur, gain, from, to, q: 3, attack: dur * 0.9, release: 0.02 })
  tone(bus, { freq: from / 3, glideTo: to / 4, sweep: 1, start, dur, wave: 'triangle', gain: gain * 0.25, attack: dur * 0.9, decay: 0.05, sustain: 1, release: 0.02 })
}

/** 呼啸：带通从高扫到低的噪声，像物体从画面一侧掠过。 */
export function whoosh(bus, { start, dur = 0.45, gain = 0.4, low = 400, high = 4000, pan = 0 }) {
  sweep(bus, { start, dur, gain, from: high, to: low, q: 2, pan, attack: dur * 0.7, release: 0.1 })
}

/** 冲击：低频重击 + 噪声爆点，适合标题落版、Logo 出现。 */
export function impact(bus, { start, gain = 1 }) {
  kick(bus, { start, gain: gain * 0.9, high: 120, low: 32 })
  tone(bus, { freq: 60, glideTo: 34, sweep: 0.4, start, dur: 1.1, gain: gain * 0.6, attack: 0.002, decay: 0.4, sustain: 0.35, release: 0.4 })
  noise(bus, { start, dur: 0.45, gain: gain * 0.4, lowpass: 900, decay: 0.12 })
}

/* ---------- 乐谱 ---------- */

const CHORD_INTERVALS = {
  '': [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6], dim7: [0, 3, 6, 9], aug: [0, 4, 8], sus2: [0, 2, 7], sus4: [0, 5, 7],
  maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], m7b5: [0, 3, 6, 10], 7: [0, 4, 7, 10], '7sus4': [0, 5, 7, 10], 6: [0, 4, 7, 9], add9: [0, 4, 7, 14],
}
const SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const CHORD_NAME = /^([A-G][#b]?)(maj7|m7b5|7sus4|add9|dim7|maj|sus2|sus4|dim|aug|m7|m|7|6)?$/
const midiToFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12)

/** 音名 → 频率。noteToFreq('A4') = 440。 */
export function noteToFreq(name) {
  const match = /^([A-G])(#|b)?(-?\d+)$/.exec(String(name))
  if (match === null) throw new Error(`无法识别的音名：${name}`)
  const midi = SEMITONES[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0) + (Number(match[3]) + 1) * 12
  return midiToFreq(midi)
}

/** 和弦名（如 Am、F、Gmaj7）→ 根音（C3 所在八度）与和弦音的半音数。 */
const parseChord = (name) => {
  const match = CHORD_NAME.exec(String(name).trim())
  if (match === null) throw new Error(`无法识别的和弦：${name}`)
  const accidental = match[1][1] === '#' ? 1 : match[1][1] === 'b' ? -1 : 0
  return { intervals: CHORD_INTERVALS[match[2] ?? ''], rootMidi: SEMITONES[match[1][0]] + accidental + 48 }
}

/** 琶音乐音名 → 和弦音的 MIDI 编号（落在 C5–C6 一带）。 */
const DEGREES = {
  root: (chord) => chord.rootMidi + 24,
  '3rd': (chord) => chord.rootMidi + chord.intervals[1] + 24,
  '5th': (chord) => chord.rootMidi + chord.intervals[2] + 24,
  '7th': (chord) => chord.rootMidi + (chord.intervals[3] ?? chord.intervals[2] + 12) + 24,
  octave: (chord) => chord.rootMidi + 36,
  high: (chord) => chord.rootMidi + chord.intervals[2] + 36,
  '9th': (chord) => chord.rootMidi + 38,
}

export const DEFAULT_SCORE = {
  bpm: 120,
  bars: 4,
  beatsPerBar: 4,
  progression: ['Am', 'F', 'C', 'G'],
  arp: ['root', '5th', 'octave', '3rd', 'octave', '5th', '3rd', '5th'],
  drums: {
    kick: [1, 0, 0, 0, 1, 0, 0, 0],
    snare: [0, 0, 1, 0, 0, 0, 1, 0],
    hat: [1, 1, 1, 1, 1, 1, 1, 1],
  },
}

const clamp = (value, min, max, fallback) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback)

/** 把任意长度的 0/1 图案补齐或截断成一小节的半拍网格。 */
const toStepPattern = (value, fallback, steps) => {
  const source = Array.isArray(value) && value.length > 0 ? value : fallback
  return Array.from({ length: steps }, (_, i) => (Number(source[i % source.length]) > 0 ? 1 : 0))
}

/** 校验并补全乐谱：所有字段都可省略，省略时用 DEFAULT_SCORE 的值；drums 写 null 表示不要鼓。 */
export function parseScore(input) {
  const raw = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const beatsPerBar = Math.round(clamp(raw.beatsPerBar, 1, 12, DEFAULT_SCORE.beatsPerBar))
  const steps = beatsPerBar * 2
  // `drums: null` means "no drums", so only a missing key falls back to the default kit.
  const drums = raw.drums === undefined ? DEFAULT_SCORE.drums : raw.drums
  const arpSource = Array.isArray(raw.arp) && raw.arp.length > 0 ? raw.arp : DEFAULT_SCORE.arp
  const score = {
    bpm: clamp(raw.bpm, 30, 300, DEFAULT_SCORE.bpm),
    bars: Math.round(clamp(raw.bars, 1, 128, DEFAULT_SCORE.bars)),
    beatsPerBar,
    progression: (Array.isArray(raw.progression) && raw.progression.length > 0 ? raw.progression : DEFAULT_SCORE.progression).map(parseChord),
    arp: Array.from({ length: steps }, (_, i) => arpSource[i % arpSource.length]),
    parts: { pad: true, bass: true, arp: true, ...(raw.parts ?? {}) },
    drums: drums === null ? null : {
      kick: toStepPattern(drums.kick, DEFAULT_SCORE.drums.kick, steps),
      snare: toStepPattern(drums.snare, DEFAULT_SCORE.drums.snare, steps),
      hat: toStepPattern(drums.hat, DEFAULT_SCORE.drums.hat, steps),
      openHat: toStepPattern(drums.openHat, [], steps),
    },
  }
  for (const name of score.arp) {
    if (!(name in DEGREES)) throw new Error(`无法识别的琶音乐音：${name}（可选 ${Object.keys(DEGREES).join(' / ')}）`)
  }
  return score
}

/**
 * 把乐谱渲染成一条时间线。所有音都落在半拍网格上：
 * 第 step 个半拍出现的时刻是 step × 30 ÷ bpm 秒，画面用 src/beats.ts 的同一公式换算成帧。
 */
export function renderScore(input) {
  const score = parseScore(input)
  random = mulberry32(1)
  const beatSec = 60 / score.bpm
  const stepSec = beatSec / 2
  const stepsPerBar = score.beatsPerBar * 2
  const musicSec = score.bars * stepsPerBar * stepSec
  const bus = new Bus(musicSec + 0.25)
  for (let bar = 0; bar < score.bars; bar += 1) {
    const chord = score.progression[bar % score.progression.length]
    const barStart = bar * stepsPerBar * stepSec
    if (score.parts.pad) {
      pad(bus, { freqs: chord.intervals.map((interval) => midiToFreq(chord.rootMidi + interval)), start: barStart, dur: stepsPerBar * stepSec, gain: 0.3 })
    }
    for (let beat = 0; beat < score.beatsPerBar; beat += 1) {
      // 每拍一个根音；小节最后一拍换成五音，给下一小节一个「要走」的感觉。
      if (score.parts.bass) {
        const fifth = beat === score.beatsPerBar - 1 ? chord.intervals[2] : 0
        bass(bus, { freq: midiToFreq(chord.rootMidi - 12 + fifth), start: barStart + beat * beatSec, dur: beatSec * 0.8, gain: 0.6 })
      }
    }
    for (let step = 0; step < stepsPerBar; step += 1) {
      const at = barStart + step * stepSec
      if (score.parts.arp) {
        const accent = step % 2 === 0
        pluck(bus, { freq: midiToFreq(DEGREES[score.arp[step]](chord)), start: at, dur: stepSec * 3, gain: accent ? 0.3 : 0.22, pan: accent ? -0.35 : 0.35 })
      }
      if (score.drums !== null) {
        if (score.drums.kick[step]) kick(bus, { start: at, gain: 0.62 })
        if (score.drums.snare[step]) snare(bus, { start: at, gain: 0.62 })
        if (score.drums.hat[step]) hat(bus, { start: at, gain: step % 2 === 0 ? 0.3 : 0.2 })
        if (score.drums.openHat[step]) hat(bus, { start: at, open: true, gain: 0.32 })
      }
    }
  }
  return finalize(bus, musicSec, score)
}

/** 归一化到 -1 dBFS 并转成 16-bit 整数；musicSec 之后做收尾淡出，避免硬切出「咔」声。 */
function finalize(bus, musicSec, info) {
  const { left, right, length } = bus
  const fadeFrom = Math.round((musicSec + 0.05) * SAMPLE_RATE)
  for (let i = fadeFrom; i < length; i += 1) {
    const level = (length - i) / (length - fadeFrom)
    left[i] *= level
    right[i] *= level
  }
  let peak = 0
  for (let i = 0; i < length; i += 1) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
  const pre = peak > 0 ? 1 / peak : 1
  // 总线压缩：阈值 0.3、3.5:1、起音 1.5 ms、释放 120 ms。先归一化到 1.0 再压，
  // 拨弦和鼓的瞬间尖峰被压下去，持续的铺底和低音就显得更饱满。
  const threshold = 0.3
  const ratio = 3.5
  const attack = 1 - Math.exp(-1 / (SAMPLE_RATE * 0.0015))
  const release = 1 - Math.exp(-1 / (SAMPLE_RATE * 0.12))
  let envelope = 0
  for (let i = 0; i < length; i += 1) {
    const l = left[i] * pre
    const r = right[i] * pre
    const level = Math.max(Math.abs(l), Math.abs(r))
    envelope += (level - envelope) * (level > envelope ? attack : release)
    const gain = envelope > threshold ? Math.pow(threshold / envelope, 1 - 1 / ratio) : 1
    left[i] = l * gain
    right[i] = r * gain
  }
  peak = 0
  for (let i = 0; i < length; i += 1) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
  const norm = peak > 0 ? 0.89 / peak : 1
  const toInt = (sample) => Math.max(-32768, Math.min(32767, Math.round(sample * norm * 32767)))
  const leftPcm = new Int16Array(length)
  const rightPcm = new Int16Array(length)
  for (let i = 0; i < length; i += 1) {
    leftPcm[i] = toInt(left[i])
    rightPcm[i] = toInt(right[i])
  }
  // renderScore passes the parsed score (bars × beatsPerBar); renderTimeline passes beats: 0.
  const beats = info.beats ?? (info.bars ?? 0) * (info.beatsPerBar ?? 0)
  return { left: leftPcm, right: rightPcm, seconds: length / SAMPLE_RATE, bpm: info.bpm, beats }
}

/** 写 16-bit PCM 立体声 WAV（44100 Hz）。 */
export function writeWav(path, { left, right }) {
  const frames = Math.min(left.length, right.length)
  const dataSize = frames * 4
  const buffer = Buffer.alloc(44 + dataSize)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + dataSize, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20) // PCM
  buffer.writeUInt16LE(2, 22) // stereo
  buffer.writeUInt32LE(SAMPLE_RATE, 24)
  buffer.writeUInt32LE(SAMPLE_RATE * 4, 28)
  buffer.writeUInt16LE(4, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(dataSize, 40)
  for (let i = 0; i < frames; i += 1) {
    buffer.writeInt16LE(left[i], 44 + i * 4)
    buffer.writeInt16LE(right[i], 46 + i * 4)
  }
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, buffer)
  return buffer.length
}

/** 新建一条 seconds 秒长的空时间线交给 build 排音符，用于生成独立音效。 */
export function renderTimeline(seconds, build) {
  random = mulberry32(1)
  const bus = new Bus(seconds)
  build(bus)
  return finalize(bus, seconds, { bpm: 120, beats: 0 })
}

function main(argv) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const out = resolve(root, argv[2] ?? 'public/bgm.wav')
  const result = renderScore(JSON.parse(readFileSync(resolve(root, 'src/score.json'), 'utf8')))
  const bytes = writeWav(out, result)
  process.stdout.write(`${JSON.stringify({ ok: true, file: out, bpm: result.bpm, beats: result.beats, seconds: Number(result.seconds.toFixed(3)), bytes })}\n`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv)
  } catch (error) {
    process.stderr.write(`${error?.message ?? error}\n`)
    process.exitCode = 1
  }
}
