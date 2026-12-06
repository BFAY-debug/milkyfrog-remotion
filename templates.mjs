// 项目模板：把 index.js 里原先内联的字符串模板搬出来，模板源码放在 templates/ 目录，可以直接按真实文件维护。
// 每个模板 = 一组「原样拷贝」的文件 + 一份由 {{占位符}} 填充的 Scene.tsx。
import { readFileSync } from 'node:fs'

export const REMOTION_VERSION = '4.0.548'
export const REACT_VERSION = '18.3.1'

const read = (name) => readFileSync(new URL(`./templates/${name}`, import.meta.url), 'utf8')

export const TEMPLATE_FILES = {
  sceneDefault: read('scene-default.tsx'),
  sceneBeat: read('scene-beat.tsx'),
  sceneThree: read('scene-three.tsx'),
  scoreJson: read('score.json'),
  beatsTs: read('beats.ts'),
  makeAudioMjs: read('make-audio.mjs')
}

/**
 * 把 {{NAME}} 换成值（写在 JSX 表达式里的位置，如 style={{BG}}）；@@NAME@@ 额外包一层花括号，
 * 供 JSX 子节点使用（<div>@@TEXT@@</div>）。漏填会直接抛错，避免把占位符写进用户项目。
 */
export const fill = (text, values) => {
  const lookup = (key) => {
    if (!(key in values)) throw new Error(`template token {{${key}}} has no value`)
    return String(values[key])
  }
  let output = text.replace(/\{\{([A-Z0-9_]+)\}\}/gu, (_, key) => lookup(key))
  output = output.replace(/@@([A-Z0-9_]+)@@/gu, (_, key) => `{${lookup(key)}}`)
  const leftover = output.match(/\{\{[A-Z0-9_]+\}\}|@@[A-Z0-9_]+@@/u)
  if (leftover) throw new Error(`template token ${leftover[0]} was not filled`)
  return output
}

const TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "lib": ["ES2020", "DOM"]
  },
  "include": ["src"]
}
`

const INDEX_TS = `import {registerRoot} from 'remotion';
import {RemotionRoot} from './Root';

registerRoot(RemotionRoot);
`

const ROOT_TSX = `import React from 'react';
import {Composition} from 'remotion';
import {Scene} from './Scene';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="{{ID}}"
        component={Scene}
        durationInFrames={{{DURATION}}}
        fps={{{FPS}}}
        width={{{WIDTH}}}
        height={{{HEIGHT}}}
      />
    </>
  );
};
`

const packageJson = ({ id, scene }) => {
  const dependencies = {
    '@remotion/cli': REMOTION_VERSION,
    '@remotion/google-fonts': REMOTION_VERSION,
    '@remotion/layout-utils': REMOTION_VERSION,
    '@remotion/media': REMOTION_VERSION,
    '@remotion/transitions': REMOTION_VERSION,
    react: REACT_VERSION,
    'react-dom': REACT_VERSION,
    remotion: REMOTION_VERSION
  }
  const devDependencies = {'@types/react': '18.3.3', typescript: '5.5.4'}
  if (scene === 'three') {
    Object.assign(dependencies, {'@react-three/fiber': '8.18.0', '@remotion/three': REMOTION_VERSION, three: '0.170.0'})
    devDependencies['@types/three'] = '0.170.0'
  }
  const scripts = {
    start: 'remotion studio',
    build: `remotion render src/index.ts ${id} out/video.mp4`,
    audio: 'node scripts/make-audio.mjs'
  }
  return `${JSON.stringify({name: id, version: '1.0.0', private: true, scripts, dependencies, devDependencies}, null, 2)}\n`
}

const SCENE_FILES = {
  default: 'sceneDefault',
  beat: 'sceneBeat',
  three: 'sceneThree'
}

/** 自带配乐工具箱的模板：脚本 + 乐谱 + 节拍换算，画面按拍点运动。 */
const hasAudioKit = (scene) => scene === 'beat' || scene === 'three'

/** 模板清单。entryPoint 固定 src/index.ts，合成 id 等于模板 id。 */
export const TEMPLATES = [
  {
    id: 'pulse-title',
    scene: 'beat',
    title: '脉冲标题',
    description: '深色背景 + 霓虹光晕，标题随代码合成的配乐卡点跳动。',
    width: 1920,
    height: 1080,
    // 4 小节 × 4 拍 × 15 帧（120 BPM、30 fps），画面与 bgm.wav 等长。
    durationInFrames: 240,
    bg: '#070b14',
    accent: '#35e0ff',
    accent2: '#ff4fa3',
    text: 'PULSE\n脉冲标题',
    subtitle: '用代码生成的第一个画面'
  },
  {
    id: 'social-pop',
    scene: 'default',
    title: '竖版社交卡片',
    description: '高饱和竖版构图，适合短视频、朋友圈、小红书。',
    width: 1080,
    height: 1920,
    durationInFrames: 180,
    bg: '#1a0b2e',
    accent: '#ffe14d',
    accent2: '#ff4fa3',
    text: '今天也要\n闪闪发光',
    subtitle: '竖版社交卡片 · 1080×1920'
  },
  {
    id: 'product-reveal',
    scene: 'default',
    title: '产品发布',
    description: '黑金极简风格，适合新品预告、产品展示。',
    width: 1920,
    height: 1080,
    durationInFrames: 180,
    bg: '#0b0b0b',
    accent: '#d8b45a',
    accent2: '#ffffff',
    text: 'PRODUCT\n新品发布',
    subtitle: '极简产品预告 · 1920×1080'
  },
  {
    id: 'three-scene',
    scene: 'three',
    title: '三维场景',
    description: 'Three.js 光柱阵列随配乐起伏，镜头环绕，适合科技感片头。',
    width: 1920,
    height: 1080,
    durationInFrames: 240,
    bg: '#05070d',
    accent: '#35e0ff',
    accent2: '#ff4fa3',
    text: 'THREE\n三维场景',
    subtitle: 'Three.js + 程序化配乐 · 1920×1080'
  }
].map((entry) => ({...entry, files: buildTemplateFiles(entry)}))

function literal(value) {
  return JSON.stringify(value)
}

export function buildTemplateFiles(template) {
  const scene = SCENE_FILES[template.scene] ?? SCENE_FILES.default
  const fps = 30
  const duration = template.durationInFrames
  const beatScene = template.scene !== 'default'
  // 默认场景：标题占前 55%，副标题从 40% 进入；卡点场景的时序由 src/beats.ts 在画面里按小节算。
  const values = {
    BG: literal(template.bg),
    ACCENT: literal(template.accent),
    ACCENT2: literal(template.accent2),
    TEXT: literal(template.text),
    SUBTITLE: literal(template.subtitle),
    TITLE_DURATION: beatScene ? duration : Math.max(30, Math.round(duration * 0.55)),
    SUB_FROM: beatScene ? 0 : Math.max(12, Math.round(duration * 0.4)),
    SUB_DURATION: beatScene ? duration : Math.max(20, Math.round(duration * 0.6)),
    ID: template.id,
    DURATION: duration,
    FPS: fps,
    WIDTH: template.width,
    HEIGHT: template.height
  }
  const files = {
    'package.json': packageJson({id: template.id, scene: template.scene}),
    'tsconfig.json': TSCONFIG,
    'src/index.ts': INDEX_TS,
    'src/Root.tsx': fill(ROOT_TSX, values),
    'src/Scene.tsx': fill(TEMPLATE_FILES[scene], values)
  }
  if (hasAudioKit(template.scene)) {
    files['src/score.json'] = TEMPLATE_FILES.scoreJson
    files['src/beats.ts'] = TEMPLATE_FILES.beatsTs
    files['scripts/make-audio.mjs'] = TEMPLATE_FILES.makeAudioMjs
  }
  return files
}
