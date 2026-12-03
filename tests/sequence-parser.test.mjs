// Unit tests for the scene-outline parser (parseSequenceScenes in index.js).
//
// The parser is extracted from index.js verbatim, so the tests always exercise the
// shipped code. `typescript` is a devDependency: run `npm install` in the plugin
// root, or point NODE_PATH at a node_modules directory that contains typescript.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const indexSource = readFileSync(join(root, 'index.js'), 'utf8')
const START = '  const loadTypeScript = (projectRoot) => {'
const END = '  /** Outline plus the exact component source'
const startAt = indexSource.indexOf(START)
const endAt = indexSource.indexOf(END)
if (startAt < 0 || endAt < 0 || endAt < startAt) {
  throw new Error('outline parser not found in index.js (loadTypeScript / parseSequenceScenes)')
}
const parserSource = indexSource.slice(startAt, endAt)
  .replaceAll('import.meta.url', JSON.stringify(import.meta.url))
const { parseSequenceScenes, rewriteSceneTag } = new Function(
  'createRequire',
  'join',
  `${parserSource}\nreturn { parseSequenceScenes, rewriteSceneTag }`,
)(createRequire, join)

// Fail fast with a readable message when typescript is not resolvable.
const probe = parseSequenceScenes('', 'Scene.tsx', root)
if (probe.ok !== true && probe.error === 'typescript not installed') {
  console.error('typescript is not resolvable: run `npm install` in the plugin root, or set NODE_PATH to a node_modules directory that contains typescript')
  process.exit(1)
}

let passed = 0
let failed = 0
const parse = (source, frameContext) => parseSequenceScenes(source, 'Scene.tsx', root, frameContext)
const outline = (result) => result.scenes.map(({ index, from, durationInFrames, label }) => ({ index, from, durationInFrames, label }))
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

// 1. Legacy template style: nested <Sequence>, named constant, JSX text label.
const nested = parse(`
  const TITLE_FRAMES = 45
  export const Scene = () => (
    <AbsoluteFill>
      <Sequence from={0} durationInFrames={TITLE_FRAMES} name="标题">
        <Sequence from={10} durationInFrames={20}><h1>副标题</h1></Sequence>
      </Sequence>
      <Sequence from={TITLE_FRAMES} durationInFrames={30} />
    </AbsoluteFill>
  )`)
eq('nested Sequence with a named constant', outline(nested), [
  { index: 0, from: 0, durationInFrames: 45, label: '标题' },
  { index: 1, from: 10, durationInFrames: 20, label: '副标题' },
  { index: 2, from: 45, durationInFrames: 30, label: '场景 3' },
])

// 2. Official Studio timeline style: <Track> with per-child `from`, frame math on fps.
const track = parse(`
  export const Timeline = () => {
    const { fps, durationInFrames } = useVideoConfig()
    return (
      <Track>
        <Chapter name="Intro" durationInFrames={fps} />
        <Chapter name="Feature" from={3 * fps} durationInFrames={4 * fps}>
          <Sequence from={fps} durationInFrames={fps} name="Detail" />
        </Chapter>
        <Audio name="Closing" src={staticFile('a.mp3')} from={(7 + 1) * fps} durationInFrames={durationInFrames / 2} />
      </Track>
    )
  }`, { fps: 30, durationInFrames: 120 })
eq('Track with fps math and nested Sequence', outline(track), [
  { index: 0, from: 0, durationInFrames: 30, label: 'Intro' },
  { index: 1, from: 90, durationInFrames: 120, label: 'Feature' },
  { index: 2, from: 120, durationInFrames: 30, label: 'Detail' },
  { index: 3, from: 240, durationInFrames: 60, label: 'Closing' },
])

// 3. TransitionSeries: a transition overlaps the tail of the previous scene and
//    the head of the next one; `from` shifts relative to that overlapped position.
const transitions = parse(`
  export const Scene = () => (
    <TransitionSeries>
      <TransitionSeries.Sequence durationInFrames={60}><A /></TransitionSeries.Sequence>
      <TransitionSeries.Transition timing={linearTiming({ durationInFrames: 15 })} />
      <TransitionSeries.Sequence durationInFrames={60} from={-15}><B /></TransitionSeries.Sequence>
      <TransitionSeries.Transition durationInFrames={10} />
      <TransitionSeries.Sequence durationInFrames={60}><C /></TransitionSeries.Sequence>
    </TransitionSeries>
  )`)
eq('TransitionSeries overlap and from offset', outline(transitions), [
  { index: 0, from: 0, durationInFrames: 60, label: '场景 1' },
  { index: 1, from: 30, durationInFrames: 60, label: '场景 2' },
  { index: 2, from: 80, durationInFrames: 60, label: '场景 3' },
])

// 4. Series.Sequence: legacy `offset` attribute, string-literal numbers, rounding.
const legacy = parse(`
  export const Scene = () => (
    <Series>
      <Series.Sequence durationInFrames="48" offset={5}>开场白</Series.Sequence>
      <Series.Sequence durationInFrames={fps / 4} />
    </Series>
  )`, { fps: 30 })
eq('Series offset attribute and rounding', outline(legacy), [
  { index: 0, from: 5, durationInFrames: 48, label: '开场白' },
  { index: 1, from: 53, durationInFrames: 8, label: '场景 2' },
])

// 5. Without composition metadata the frame math stays unresolved (null, not 0).
const noContext = parse(
  '<Track><Chapter name="Intro" from={3 * fps} durationInFrames={4 * fps} /><Chapter name="X" durationInFrames={1 / 0} /></Track>',
)
eq('unresolved frame math without metadata', outline(noContext), [
  { index: 0, from: 0, durationInFrames: null, label: 'Intro' },
  { index: 1, from: 0, durationInFrames: null, label: 'X' },
])
eq('division by zero is unresolved', noContext.scenes[1].durationInFrames, null)

// 6. Result shape: every scene carries source offsets for the editor jump.
eq('scenes carry integer source offsets', noContext.ok === true
  && noContext.scenes.every((scene) => Number.isInteger(scene.start) && Number.isInteger(scene.end) && scene.end > scene.start), true)

// 7. Nothing scene-like: ok with an empty outline, not an error.
eq('plain composition yields no scenes', outline(parse('export const Scene = () => <AbsoluteFill />')), [])

// 8. Every scene records the frame its own `from` attribute is measured from, so the
//    timeline editor can convert an absolute frame back into the attribute.
const layers = parse(
  '<Sequence from={30} durationInFrames={200} name="外层"><Sequence from={10} durationInFrames={50} name="内层" /></Sequence>'
  + '<TransitionSeries><TransitionSeries.Sequence from={5} durationInFrames={40} name="A" /><Transition timing={linearTiming({ durationInFrames: 10 })} />'
  + '<TransitionSeries.Sequence durationInFrames={40} name="B" /><TransitionSeries.Sequence from={-10} durationInFrames={30} name="C" /></TransitionSeries>',
  { fps: 30, durationInFrames: 1000 },
)
eq('relativeTo per scene kind', layers.scenes.map(({ from, relativeTo, label }) => ({ from, relativeTo, label })), [
  { from: 30, relativeTo: 0, label: '外层' },
  { from: 40, relativeTo: 30, label: '内层' },
  { from: 5, relativeTo: 0, label: 'A' },
  { from: 35, relativeTo: 35, label: 'B' },
  { from: 65, relativeTo: 75, label: 'C' },
])
const trackOnly = parse('<Track><Chapter name="Intro" from={20} durationInFrames={30} /><Chapter name="Detail" from={50} durationInFrames={30} /></Track>')
eq('Track children are relative to the track', trackOnly.scenes.map((scene) => scene.relativeTo), [0, 0])

// 9. The editor writes absolute frames; rewriteSceneTag converts them back and keeps
//    every other attribute, whatever the tag is called.
eq('rewrite converts absolute to relative and adds missing attributes',
  rewriteSceneTag('<Chapter name="Intro" />', 65, 40, 20), '<Chapter name="Intro" from={45} durationInFrames={40} />')
eq('rewrite keeps tag names with a dot and unrelated attributes',
  rewriteSceneTag('<TransitionSeries.Sequence name="B" durationInFrames={40} />', 100, 25, 85), '<TransitionSeries.Sequence name="B" durationInFrames={25} from={15} />')
eq('rewrite replaces string attributes',
  rewriteSceneTag('<Sequence from="10" durationInFrames="20" name="x" />', 30, 50, 0), '<Sequence from={30} durationInFrames={50} name="x" />')
eq('rewrite ignores invalid input', rewriteSceneTag('<Sequence from={10} />', NaN, -1, 0), '<Sequence from={10} />')
let beforeParent = ''
try { rewriteSceneTag('<Sequence from={10} />', 5, 10, 30) } catch (error) { beforeParent = String(error.message) }
eq('rewrite refuses a start before the parent start', beforeParent, '场景起点不能早于父级场景的起点')

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
