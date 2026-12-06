// Unit tests for the procedural audio kit shipped with the beat-synced templates:
// templates/make-audio.mjs (synthesizer + score renderer) and templates.mjs (project templates).
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { TEMPLATES } from '../templates.mjs'
import { DEFAULT_SCORE, SAMPLE_RATE, parseScore, renderScore, writeWav } from '../templates/make-audio.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let passed = 0
let failed = 0
const eq = (name, actual, expected) => {
  const a = JSON.stringify(actual)
  const b = JSON.stringify(expected)
  if (a === b) {
    passed += 1
    console.log(`ok   ${name}`)
    return
  }
  failed += 1
  console.log(`FAIL ${name}\n  expected ${b}\n  actual   ${a}`)
}
const ok = (name, condition, detail = '') => {
  if (condition) {
    passed += 1
    console.log(`ok   ${name}`)
    return
  }
  failed += 1
  console.log(`FAIL ${name}${detail ? ` (${detail})` : ''}`)
}

// 1. The default score: 4 bars × 4 beats at 120 BPM = 8 s of music + 0.25 s tail.
const score = parseScore(DEFAULT_SCORE)
const music = renderScore(DEFAULT_SCORE)
eq('default score length in seconds', music.seconds, 8.25)
eq('default score beat count', music.beats, 16)
eq('stereo channels of equal length', [music.left.length, music.right.length], [Math.round(8.25 * SAMPLE_RATE), Math.round(8.25 * SAMPLE_RATE)])

// 2. WAV written to disk: 44-byte header, 16-bit stereo 44.1 kHz, data length matches.
const dir = mkdtempSync(join(tmpdir(), 'milkyfrog-audio-'))
try {
  const wavPath = join(dir, 'bgm.wav')
  const bytes = writeWav(wavPath, music)
  const wav = readFileSync(wavPath)
  eq('writeWav returns the file size', bytes, statSync(wavPath).size)
  eq('WAV RIFF/WAVE/fmt headers', [wav.toString('ascii', 0, 4), wav.toString('ascii', 8, 12), wav.toString('ascii', 12, 16)], ['RIFF', 'WAVE', 'fmt '])
  eq('WAV format: PCM, stereo, 44100 Hz, 16-bit', [wav.readUInt16LE(20), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt16LE(34)], [1, 2, 44100, 16])
  eq('WAV data chunk size', wav.readUInt32LE(40), music.left.length * 4)

  // 3. Every beat (every 0.5 s) carries a drum hit: energy right after the beat line
  //    is clearly higher than right before it.
  const energy = (from, to) => {
    let sum = 0
    for (let i = Math.max(0, Math.round(from * SAMPLE_RATE)); i < Math.min(music.left.length, Math.round(to * SAMPLE_RATE)); i += 1) {
      sum += music.left[i] * music.left[i] + music.right[i] * music.right[i]
    }
    return sum
  }
  let weak = 0
  let minRatio = Infinity
  for (let beat = 1; beat < 16; beat += 1) {
    const at = beat * 0.5
    const ratio = energy(at, at + 0.02) / Math.max(1, energy(at - 0.02, at))
    minRatio = Math.min(minRatio, ratio)
    if (ratio < 1.2) weak += 1
    // and the half-beat offsets are quieter than the beat itself
    const off = energy(at + 0.25, at + 0.27) / Math.max(1, energy(at, at + 0.02))
    ok(`beat ${beat}: on-beat energy dominates the off-beat`, off < 1, `ratio ${off.toFixed(2)}`)
  }
  ok('every beat has a transient (min on/off ratio over 15 beats)', weak === 0, `min ratio ${minRatio.toFixed(2)}`)

  // 4. Deterministic output and a sane level (not silent, not clipped flat).
  const again = renderScore(DEFAULT_SCORE)
  eq('rendering is deterministic', again.left.every((value, i) => value === music.left[i] && again.right[i] === music.right[i]), true)
  const peak = music.left.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  ok('peak normalized near 0.89 full scale', peak > 26000 && peak <= 29200, `peak ${peak}`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}

// 5. Score validation.
eq('bpm is clamped to 30–300', [parseScore({ bpm: 1000 }).bpm, parseScore({ bpm: 1 }).bpm, parseScore({}).bpm], [300, 30, 120])
eq('drums: null removes the drum kit', parseScore({ drums: null }).drums, null)
eq('openHat defaults to silence', parseScore({}).drums.openHat, [0, 0, 0, 0, 0, 0, 0, 0])
eq('3/4 time uses a 6-step grid', [parseScore({ beatsPerBar: 3 }).drums.kick.length, parseScore({ beatsPerBar: 3 }).arp.length], [6, 6])
const errorOf = (input) => { try { parseScore(input); return '' } catch (error) { return String(error.message) } }
ok('unknown chord is rejected', errorOf({ progression: ['H7'] }).includes('无法识别的和弦'), errorOf({ progression: ['H7'] }))
ok('unknown arp degree is rejected', errorOf({ arp: ['fourth'] }).includes('无法识别的琶音乐音'), errorOf({ arp: ['fourth'] }))
const silentDrums = renderScore({ drums: null, parts: { pad: false, bass: false, arp: false } })
eq('every part switched off renders silence', silentDrums.left.every((value) => value === 0), true)

// 6. Templates: every project is complete, token-free and on one Remotion version.
const TOKEN = /\{\{[A-Z0-9_]+\}\}|@@[A-Z0-9_]+@@/u
const ids = TEMPLATES.map((template) => template.id)
eq('template ids', ids, ['pulse-title', 'social-pop', 'product-reveal', 'three-scene'])
const KIT = ['scripts/make-audio.mjs', 'src/score.json', 'src/beats.ts']
for (const template of TEMPLATES) {
  const names = Object.keys(template.files)
  const leftovers = names.filter((name) => TOKEN.test(template.files[name]))
  eq(`${template.id}: no unfilled template tokens`, leftovers, [])
  for (const name of ['package.json', 'tsconfig.json', 'src/index.ts', 'src/Root.tsx', 'src/Scene.tsx']) {
    ok(`${template.id}: ships ${name}`, names.includes(name))
  }
  const pkg = JSON.parse(template.files['package.json'])
  const remotionDeps = Object.entries(pkg.dependencies).filter(([name]) => name === 'remotion' || name.startsWith('@remotion/'))
  ok(`${template.id}: every Remotion package is 4.0.548`, remotionDeps.length >= 6 && remotionDeps.every(([, version]) => version === '4.0.548'), JSON.stringify(remotionDeps))
  ok(`${template.id}: React 18.3.1`, pkg.dependencies.react === '18.3.1' && pkg.dependencies['react-dom'] === '18.3.1')
  ok(`${template.id}: Root.tsx declares the template duration`, template.files['src/Root.tsx'].includes(`durationInFrames={${template.durationInFrames}}`), '')
  const hasKit = template.scene === 'beat' || template.scene === 'three'
  eq(`${template.id}: audio kit ${hasKit ? 'present' : 'absent by design'}`, KIT.every((name) => names.includes(name)), hasKit)
  if (hasKit) {
    const scoreJson = JSON.parse(template.files['src/score.json'])
    const framesPerBeat = (30 * 60) / scoreJson.bpm
    eq(`${template.id}: duration is a whole number of bars`, template.durationInFrames, scoreJson.bars * scoreJson.beatsPerBar * framesPerBeat)
    ok(`${template.id}: Scene reads the beat grid and guards the audio file`, template.files['src/Scene.tsx'].includes("from './beats'") && template.files['src/Scene.tsx'].includes('getStaticFiles()'))
    eq(`${template.id}: ships the same synthesizer as the plugin`, template.files['scripts/make-audio.mjs'] === readFileSync(join(root, 'templates/make-audio.mjs'), 'utf8'), true)
  } else {
    ok(`${template.id}: silent template does not reference audio`, !template.files['src/Scene.tsx'].includes('bgm.wav'))
  }
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
