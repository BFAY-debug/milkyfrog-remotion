import score from './score.json'

/**
 * 乐谱的时间信息，与 scripts/make-audio.mjs 共用同一份 score.json。
 * 改 BPM / 小节数后重新运行脚本，这里的常量和拍点会一起变。
 */
export const BPM = score.bpm
export const BEATS_PER_BAR = score.beatsPerBar
export const BARS = score.bars
export const TOTAL_BEATS = score.bars * score.beatsPerBar

/** 一拍等于多少帧。120 BPM、30 fps 时是 15 帧。 */
export const framesPerBeat = (fps: number) => (fps * 60) / BPM

/** 当前是第几拍（从 0 开始）。 */
export const beatIndex = (frame: number, fps: number) => Math.floor(frame / framesPerBeat(fps))

/** 当前是第几小节（从 0 开始）。 */
export const barIndex = (frame: number, fps: number) => Math.floor(beatIndex(frame, fps) / BEATS_PER_BAR)

/** 拍内进度 0 → 1，每拍重新从 0 开始，可用来做脉冲。 */
export const beatPhase = (frame: number, fps: number) => (frame / framesPerBeat(fps)) % 1

/** 某一拍、某一小节的起始帧，适合直接写进 <Sequence from={…}> 让转场落在拍点上。 */
export const beatFrame = (beat: number, fps: number) => Math.round(beat * framesPerBeat(fps))
export const barFrame = (bar: number, fps: number) => Math.round(bar * BEATS_PER_BAR * framesPerBeat(fps))
