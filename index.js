/**
 * Host half of the milkyfrog-remotion bundle.
 *
 * One operation, two callers (DSH user-actions.md):
 *  - the agent calls `remotion_render_frame` / `remotion_render_video` tools;
 *  - the workbench UI calls the same operations over `/api/milkyfrog-remotion/*`.
 * Both go through the `Studio` object below, so the panel and the agent can
 * never disagree about what was rendered.
 *
 * The Host also owns the browser bridge:
 *  - GET  /api/milkyfrog-remotion/state?sessionId=…   → per-session studio state
 *  - POST /api/milkyfrog-remotion/render              → start a still / video render
 *  - POST /api/milkyfrog-remotion/project/install     → run `npm install` for the bound project (cancel: {cancel:true})
 *  - POST /api/milkyfrog-remotion/followup            → wake the session agent with a tweak
 *  - GET  /api/milkyfrog-remotion/file?sessionId=…&kind=frame|video
 */
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, existsSync, realpathSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { basename, delimiter, dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { BUNDLED_SKILL_RANK } from '@deepseek-ai/dsh-skill'

/** Cordis function-plugin name. */
export const name = 'milkyfrog-remotion'

/** Services this plugin consumes; `skills` is the registry the bundled skills are published through. */
export const inject = ['tools', 'webServer', 'connection', 'agents', 'skills']

const API = '/api/milkyfrog-remotion'
const API_VERSION = 'v1'
const PLUGIN_VERSION = createRequire(import.meta.url)('./package.json').version
const MAX_LOG_LINES = 240
const MAX_DESKS = 50
const DESK_IDLE_TTL_MS = 24 * 60 * 60 * 1000
const PROJECT_LEASE_TTL_MS = 2 * 60 * 60 * 1000
const MAX_CHANGE_SNAPSHOT_BYTES = 4 * 1024 * 1024
const MAX_FOLLOWUP_CHARS = 20000
const MAX_OUTPUT_FILES = 30
/** `npm install` for a fresh Remotion project: 250 packages, minutes on a slow link. */
const INSTALL_TIMEOUT_MS = 20 * 60 * 1000
/** `remotion browser ensure` downloads the headless Chrome (~130 MB) once per machine. */
const BROWSER_WARMUP_TIMEOUT_MS = 10 * 60 * 1000
const ROOT_CONFIG_FILES = ['package.json', 'tsconfig.json', 'remotion.config.ts', 'remotion.config.js', 'remotion.config.mjs', 'remotion.config.cjs']
const PROMPTS_DIR = fileURLToPath(new URL('./prompts/', import.meta.url))
const DSH_HOME_DIR = process.env.DSH_HOME || join(homedir(), '.dsh')
const DATA_DIR = join(DSH_HOME_DIR, 'milkyfrog-remotion')
const USER_PROMPTS_DIR = join(DATA_DIR, 'prompts')
const SETTINGS_FILE = join(DATA_DIR, 'settings.json')
const DATA_SCHEMA_VERSION = 1
const MAX_PROMPT_BYTES = 512 * 1024
const MAX_ASSET_BYTES = 20 * 1024 * 1024

/** Build a runnable Remotion starter project from a small, self-contained template. */
function buildTemplateFiles(template) {
  const safe = (value) => JSON.stringify(value)
  const scene = `import React from 'react';
import { AbsoluteFill, Easing, interpolate, Sequence, spring, useCurrentFrame, useVideoConfig } from 'remotion';

export const Scene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const portrait = height > width;
  const enter = spring({ frame, fps, config: { damping: 16, stiffness: 120 } });
  const lift = interpolate(enter, [0, 1], [42, 0]);
  const fade = interpolate(frame, [0, 14], [0, 1], { extrapolateRight: 'clamp' });
  const exit = interpolate(frame, [durationInFrames - 20, durationInFrames], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const glow = interpolate(frame, [0, durationInFrames], [0.4, 1], { easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ backgroundColor: ${safe(template.bg)}, color: '#ffffff', fontFamily: 'Arial, sans-serif', overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: \`radial-gradient(circle at 28% 20%, ${template.accent}55, transparent 42%), radial-gradient(circle at 78% 76%, ${template.accent2}44, transparent 46%)\`, opacity: glow }} />
      <Sequence from={0} durationInFrames={${Math.max(30, Math.round(template.durationInFrames * 0.55))}} name="标题">
        <div style={{ position: 'absolute', left: '8%', right: '8%', top: portrait ? '30%' : '28%', transform: \`translateY(\${lift}px)\`, opacity: fade * exit, display: 'flex', flexDirection: 'column', gap: portrait ? 34 : 24 }}>
          <div style={{ width: portrait ? 110 : 86, height: 8, backgroundColor: ${safe(template.accent)}, borderRadius: 8 }} />
          <div style={{ fontSize: portrait ? Math.round(width * 0.12) : Math.round(width * 0.075), lineHeight: 1.02, fontWeight: 800, letterSpacing: '-0.04em', whiteSpace: 'pre-wrap', textShadow: \`0 0 38px ${template.accent}66\` }}>{${safe(template.title)}}</div>
        </div>
      </Sequence>
      <Sequence from={${Math.max(12, Math.round(template.durationInFrames * 0.4))}} durationInFrames={${Math.max(20, Math.round(template.durationInFrames * 0.6))}} name="副标题">
        <div style={{ position: 'absolute', left: '8%', right: '8%', top: portrait ? '48%' : '46%', fontSize: portrait ? 34 : 28, lineHeight: 1.4, color: '#cdd6f4', maxWidth: portrait ? '92%' : '72%', opacity: fade }}>{${safe(template.subtitle)}}</div>
      </Sequence>
      <div style={{ position: 'absolute', left: '8%', right: '8%', bottom: '8%', display: 'flex', justifyContent: 'space-between', color: ${safe(template.accent)}, fontSize: 16, letterSpacing: '0.2em', opacity: 0.8 }}>
        <span>REMOTION · CODE VIDEO</span><span>{String(Math.round(durationInFrames / fps)).padStart(2, '0')}s</span>
      </div>
    </AbsoluteFill>
  );
};
`
  return {
    'package.json': JSON.stringify({
      name: template.id,
      version: '1.0.0',
      private: true,
      scripts: { start: 'remotion studio', build: 'remotion render src/index.ts ' + template.id + ' out/video.mp4' },
      dependencies: {
        '@remotion/cli': '4.0.548', '@remotion/google-fonts': '4.0.548', '@remotion/layout-utils': '4.0.548',
        '@remotion/media': '4.0.548', '@remotion/transitions': '4.0.548',
        react: '18.3.1', 'react-dom': '18.3.1', remotion: '4.0.548',
      },
      devDependencies: { '@types/react': '18.3.3', typescript: '5.5.4' },
    }, null, 2),
    'tsconfig.json': JSON.stringify({
      compilerOptions: { target: 'ES2020', module: 'ESNext', moduleResolution: 'Bundler', jsx: 'react-jsx', strict: true, skipLibCheck: true, esModuleInterop: true },
      include: ['src'],
    }, null, 2),
    'src/index.ts': `import { registerRoot } from 'remotion';\nimport { RemotionRoot } from './Root';\nregisterRoot(RemotionRoot);\n`,
    'src/Root.tsx': `import React from 'react';\nimport { Composition } from 'remotion';\nimport { Scene } from './Scene';\nexport const RemotionRoot: React.FC = () => (\n  <Composition id=${safe(template.id)} component={Scene} durationInFrames={${template.durationInFrames}} fps={30} width={${template.width}} height={${template.height}} />\n);\n`,
    'src/Scene.tsx': scene,
  }
}

const TEMPLATES = [
  { id: 'pulse-title', title: '脉冲标题', description: '深色背景 + 霓虹光晕，适合开场标题、章节页。', width: 1920, height: 1080, durationInFrames: 150, bg: '#070b14', accent: '#35e0ff', accent2: '#ff4fa3', text: 'PULSE\n脉冲标题', subtitle: '用代码生成的第一个画面' },
  { id: 'social-pop', title: '竖版社交卡片', description: '高饱和竖版构图，适合短视频、朋友圈、小红书。', width: 1080, height: 1920, durationInFrames: 180, bg: '#1a0b2e', accent: '#ffe14d', accent2: '#ff4fa3', text: '今天也要\n闪闪发光', subtitle: '竖版社交卡片 · 1080×1920' },
  { id: 'product-reveal', title: '产品发布', description: '黑金极简风格，适合新品预告、产品展示。', width: 1920, height: 1080, durationInFrames: 180, bg: '#0b0b0b', accent: '#d8b45a', accent2: '#ffffff', text: 'PRODUCT\n新品发布', subtitle: '极简产品预告 · 1920×1080' },
].map((item) => ({ ...item, files: buildTemplateFiles(item) }))

/** ContentBlock[] projection helper. */
function textRender(fn) {
  return (_args, value) => [{ type: 'text', text: fn(value) }]
}

/**
 * Skills shipped with the plugin: `skills/<name>.md` or `skills/<name>/SKILL.md`.
 * DSH scans a project's `.dsh/skills` and the user's `~/.dsh/skills`, never an
 * installed plugin's `skills/` folder, so the host publishes them through a
 * skill-registry provider (see apply()).
 */
const SKILLS_DIR = fileURLToPath(new URL('./skills/', import.meta.url))
const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const SKILL_PROVIDER = 'milkyfrog-remotion'

/** Frontmatter fields (name / description / whenToUse) and body of one SKILL.md. */
function parseSkillDocument(raw, path) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(raw)
  if (match === null) throw new Error(`${path} has no YAML frontmatter`)
  const lines = match[1].split(/\r?\n/u)
  const field = (key) => {
    const index = lines.findIndex((item) => item.startsWith(`${key}:`))
    if (index < 0) return undefined
    const value = lines[index].slice(key.length + 1).trim()
    if (value !== '|' && value !== '>' && value !== '|-' && value !== '>-') return value.replace(/^["'](.*)["']$/u, '$1').trim()
    // Block scalar: the following indented lines belong to the field.
    const body = []
    for (const item of lines.slice(index + 1)) {
      if (item.trim() !== '' && !/^\s/u.test(item)) break
      body.push(item.trim())
    }
    return body.join(' ').trim()
  }
  return { name: field('name'), description: field('description'), whenToUse: field('whenToUse'), content: raw.slice(match[0].length).trim() }
}

/** Enumerate the bundled skills. A broken file is reported once and skipped; it never blocks the plugin. */
async function listBundledSkills(logger, signal) {
  const found = []
  let entries
  try {
    entries = await readdir(SKILLS_DIR, { withFileTypes: true })
  } catch (error) {
    logger?.warn?.(`milkyfrog-remotion: skills directory unreadable: ${String(error?.message ?? error)}`)
    return found
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const isFile = entry.isFile() && entry.name.endsWith('.md')
    if (!isFile && !entry.isDirectory()) continue
    const directory = join(SKILLS_DIR, entry.name)
    const file = isFile ? directory : join(directory, 'SKILL.md')
    try {
      const doc = parseSkillDocument(await readFile(file, { encoding: 'utf8', signal }), file)
      const name = doc.name ?? (isFile ? entry.name.replace(/\.md$/u, '') : entry.name)
      if (!SKILL_NAME_RE.test(name ?? '') || doc.description === undefined || doc.description === '') {
        throw new Error(`${file} needs a lowercase hyphenated name and a description`)
      }
      found.push({ name, description: doc.description, whenToUse: doc.whenToUse, directory: isFile ? SKILLS_DIR : directory, file })
    } catch (error) {
      if (signal?.aborted === true) throw error
      logger?.warn?.(`milkyfrog-remotion: skill "${entry.name}" is unavailable: ${String(error?.message ?? error)}`)
    }
  }
  return found
}

/** Collect a bounded request body as text. */
async function readBody(req, limit = 256 * 1024) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.byteLength
    if (size > limit) {
      req.resume()
      return undefined
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size).toString('utf8')
}

/** JSON response. */
function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

/** One per-session studio desk. */
function createStudio(ctx) {
  const desks = new Map()

  const deskOf = (sessionId) => {
    let desk = desks.get(sessionId)
    if (desk === undefined) {
      // Bound the session desk map: drop idle desks older than a day first,
      // then the least-recently-used idle desks if the map is still too big.
      if (desks.size >= MAX_DESKS) {
        const now = Date.now()
        for (const [key, value] of desks) {
          if (value.busy === null && value.install.status !== 'running' && now - value.updatedAt > DESK_IDLE_TTL_MS) desks.delete(key)
        }
        while (desks.size >= MAX_DESKS) {
          const oldest = [...desks.entries()]
            .filter(([, value]) => value.busy === null && value.install.status !== 'running' && value.preview.buildPromise === undefined)
            .sort((a, b) => a[1].updatedAt - b[1].updatedAt)[0]
          if (oldest === undefined) break
          desks.delete(oldest[0])
        }
      }
      desk = {
        projectDir: '',
        compositionId: 'HelloWorld',
        entryPoint: 'src/index.ts',
        frameIndex: 30,
        busy: null,
        frame: null,
        video: null,
        phase: 'empty',
        approvedForExport: false,
        changes: [],
        changeSeq: 0,
        snapshot: null,
        preview: {
          status: 'idle',
          progress: 0,
          version: 0,
          dir: '',
          stamp: '',
          lastStamp: '',
          builtAt: 0,
          error: null,
          lockedBy: null,
          buildPromise: undefined,
          epoch: 0,
          token: '',
        },
        // Dependency install job (`npm install` + optional browser warm-up).
        // One job per desk; it holds the project lease while running.
        install: { status: 'idle', phase: '', startedAt: 0, finishedAt: 0, exitCode: null, error: '', projectDir: '', cancel: null },
        logs: [],
        error: null,
        agentRequestAt: 0,
        agentRequestText: '',
        updatedAt: Date.now(),
      }
      desks.set(sessionId, desk)
    }
    return desk
  }

  const touch = (desk) => {
    desk.updatedAt = Date.now()
  }

  // Project-level lease: a directory may be used by one session at a time, so
  // two conversations cannot compile or render the same files concurrently.
  // The lease is reference-counted: the same session can hold one preview and
  // one render reservation at the same time, and neither releases the other's
  // claim early. Expired entries are swept defensively.
  const projectLocks = new Map()

  const sweepLocks = () => {
    const now = Date.now()
    for (const [root, lease] of projectLocks) {
      if (lease.expiresAt <= now) projectLocks.delete(root)
    }
  }

  const acquireProject = (root, sessionId, kind) => {
    sweepLocks()
    const key = resolve(root)
    const current = projectLocks.get(key)
    if (current !== undefined) {
      if (current.sessionId !== sessionId) {
        return { ok: false, holder: current.sessionId, busyKind: current.kind }
      }
      // Only the same operation kind can share a lease (reference counted).
      // Preview and render are mutually exclusive.
      if (current.kind !== kind) {
        return { ok: false, holder: sessionId, busyKind: current.kind }
      }
      current.refs += 1
      current.expiresAt = Date.now() + PROJECT_LEASE_TTL_MS
      return { ok: true, token: current.token }
    }
    const token = Symbol('project-lock')
    projectLocks.set(key, {
      sessionId,
      kind,
      token,
      refs: 1,
      at: Date.now(),
      expiresAt: Date.now() + PROJECT_LEASE_TTL_MS,
    })
    return { ok: true, token }
  }

  const releaseProject = (root, token) => {
    const key = resolve(root)
    const current = projectLocks.get(key)
    if (current === undefined || current.token !== token) return
    current.refs -= 1
    if (current.refs <= 0) projectLocks.delete(key)
  }

  const phaseOf = (desk) => desk.phase
  const setPhase = (desk, phase) => {
    if (desk.phase !== phase) {
      desk.phase = phase
      touch(desk)
    }
  }

  /** Switch a desk to a different project: clear preview, history and approval. */
  const assignProject = (desk, projectDir) => {
    const next = typeof projectDir === 'string' ? projectDir.trim() : ''
    if (next === '') return false
    if (desk.projectDir !== '' && resolve(next) === resolve(desk.projectDir)) return false
    if (desk.busy !== null) return false
    desk.projectDir = next
    desk.snapshot = null
    desk.changes = []
    desk.approvedForExport = false
    desk.frame = null
    desk.video = null
    desk.error = null
    desk.busy = null
    desk.agentRequestAt = 0
    desk.agentRequestText = ''
    desk.preview.status = 'idle'
    desk.preview.progress = 0
    desk.preview.version = 0
    desk.preview.dir = ''
    desk.preview.stamp = ''
    desk.preview.lastStamp = ''
    desk.preview.builtAt = 0
    desk.preview.error = null
    desk.preview.lockedBy = null
    desk.preview.buildPromise = undefined
    desk.preview.token = ''
    desk.preview.epoch = (desk.preview.epoch ?? 0) + 1
    setPhase(desk, 'draft')
    touch(desk)
    return true
  }

  const log = (desk, line) => {
    desk.logs.push({ time: new Date().toLocaleTimeString(), line: String(line).slice(0, 500) })
    if (desk.logs.length > MAX_LOG_LINES) desk.logs.splice(0, desk.logs.length - MAX_LOG_LINES)
    touch(desk)
  }

  const clockOf = (startedAt) => {
    const seconds = Math.max(0, Math.round((Date.now() - startedAt) / 1000))
    return `${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, '0')}s`
  }

  /** The runtime that can execute a Node CLI from this host process. */
  const nodeLaunch = () => {
    // Inside Electron (the packaged Harness) process.execPath is the app
    // binary; ELECTRON_RUN_AS_NODE turns it into a plain Node runtime.
    if (process.versions.electron !== undefined) {
      return { file: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } }
    }
    return { file: process.execPath, env: {} }
  }

  const killTree = (child) => {
    const pid = child.pid
    if (pid !== undefined) {
      try {
        if (process.platform === 'win32') {
          // Windows: walk the whole tree; `remotion render` spawns Chrome and ffmpeg.
          const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
          killer.on('error', () => {})
        } else {
          // POSIX: runCli starts the CLI as its own process group, so one
          // signal reaches the headless browser and encoder children too.
          process.kill(-pid, 'SIGKILL')
        }
      } catch { /* best effort; child.kill below still runs */ }
    }
    try { child.kill('SIGKILL') } catch { /* already gone */ }
  }

  const runCli = async (desk, args, cwd, timeoutMs) => {
    const { file, env } = nodeLaunch()
    const tmp = join(cwd, '.milkyfrog-remotion-tmp')
    await mkdir(tmp, { recursive: true })
    return new Promise((resolvePromise, reject) => {
    const child = spawn(file, args, {
      cwd,
      env: { ...process.env, ...env, TEMP: tmp, TMP: tmp, NO_COLOR: '1' },
      windowsHide: true,
      // Own process group on POSIX so killTree can take Chrome/ffmpeg down with the CLI.
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let settled = false
    let tail = ''
    const eat = (chunk) => {
      const text = String(chunk)
      tail = (tail + text).slice(-4000)
      for (const line of text.split(/\r?\n/u)) {
        const trimmed = line.trim()
        if (trimmed === '') continue
        // Skip per-frame progress chatter (Rendering 82/150, Stitching …,
        // Encoded …); the panel shows a live BUSY badge instead, and the step
        // review should stay readable.
        if (/^(?:(?:Rendering|Stitching|Encoded)\s+\d+\s*\/\s*\d+|Bundling\s+\d+%)/u.test(trimmed)) continue
        log(desk, trimmed)
      }
    }
    child.stdout.on('data', eat)
    child.stderr.on('data', eat)
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      killTree(child)
      void rm(tmp, { recursive: true, force: true }).catch(() => {})
      reject(new Error(`render timed out after ${Math.round(timeoutMs / 1000)}s`))
    }, timeoutMs)
    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      void rm(tmp, { recursive: true, force: true }).catch(() => {})
      reject(error)
    })
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      void rm(tmp, { recursive: true, force: true }).catch(() => {})
      if (code === 0) resolvePromise(tail)
      else reject(new Error(`remotion exited with code ${code}\n${tail.slice(-1500)}`))
    })
    })
  }

  const REMOTION_CLI_RELATIVE = join('node_modules', '@remotion', 'cli', 'remotion-cli.js')

  const depsReady = (root) => existsSync(join(root, REMOTION_CLI_RELATIVE))

  const checkProject = async (projectDir) => {
    if (typeof projectDir !== 'string' || projectDir.trim() === '') throw new Error('projectDir is required')
    if (!isAbsolute(projectDir)) throw new Error('projectDir must be an absolute path')
    const root = resolve(projectDir)
    const pkg = join(root, 'package.json')
    if (!existsSync(pkg)) throw new Error(`no package.json in ${root}`)
    const cli = join(root, REMOTION_CLI_RELATIVE)
    if (!existsSync(cli)) throw new Error(`Remotion CLI not installed in ${root}. Run \`npm install\` inside the project first (the MilkyFrog panel also has an "install dependencies" button)`)
    return { root, cli }
  }

  /**
   * Locate npm's `npm-cli.js` without going through a shell shim, so the
   * install job can run on the same Electron-as-Node runtime as the Remotion
   * CLI. Order: `npm_execpath` (host started via npm), a global npm next to any
   * PATH entry, the npm sitting next to the running Node binary, then a POSIX
   * `npm` symlink resolved to its real target.
   */
  const resolveNpm = () => {
    const candidates = []
    const execpath = String(process.env.npm_execpath ?? '')
    if (execpath !== '' && existsSync(execpath)) candidates.push(execpath)
    const pathList = String(process.env.PATH ?? process.env.Path ?? '').split(delimiter).filter((item) => item !== '')
    for (const dir of pathList) {
      candidates.push(join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'))
      candidates.push(join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'))
      candidates.push(join(dir, '..', 'lib64', 'node_modules', 'npm', 'bin', 'npm-cli.js'))
    }
    candidates.push(join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'))
    for (const candidate of candidates) {
      try { if (existsSync(candidate)) return candidate } catch { /* keep looking */ }
    }
    for (const dir of pathList) {
      const shim = join(dir, 'npm')
      try {
        if (!existsSync(shim)) continue
        const real = realpathSync(shim)
        const cli = join(dirname(real), 'npm-cli.js')
        return existsSync(cli) ? cli : real
      } catch { /* keep looking */ }
    }
    return null
  }

  /**
   * Background `npm install` for the desk's project, followed by an optional
   * Remotion browser warm-up (`remotion browser ensure` downloads the headless
   * Chrome that the first render would otherwise wait for). Holds the project
   * lease for the whole job so preview/render cannot start against a half
   * installed node_modules; on success the first preview build is triggered.
   */
  const startInstall = async (sessionId, input = {}) => {
    const desk = deskOf(sessionId)
    const warmBrowser = input.warmBrowser !== false
    if (typeof input.projectDir === 'string' && input.projectDir.trim() !== '') assignProject(desk, input.projectDir.trim())
    if (desk.projectDir === '') throw new Error('请先绑定项目目录')
    if (desk.install.status === 'running') return desk.install
    if (desk.busy !== null || desk.preview.buildPromise !== undefined) throw new Error('预览或渲染正在运行，请稍后再安装依赖')
    const root = resolve(desk.projectDir)
    if (!existsSync(join(root, 'package.json'))) throw new Error(`no package.json in ${root}`)
    const npmCli = resolveNpm()
    if (npmCli === null) throw new Error('未找到 npm：请安装 Node.js（自带 npm）后重新启动 DSH')
    const lease = acquireProject(root, sessionId, 'install')
    if (!lease.ok) {
      throw new Error(lease.holder === sessionId ? '预览或渲染正在运行，请稍后再安装依赖' : '项目正在被另一个对话使用，请稍后再试')
    }
    const job = { status: 'running', phase: 'deps', startedAt: Date.now(), finishedAt: 0, exitCode: null, error: '', projectDir: root, cancel: null }
    desk.install = job
    desk.error = null
    log(desk, `◆ 安装依赖 npm install（${root}）`)
    touch(desk)
    const { file, env } = nodeLaunch()
    const run = (args, cwd, timeoutMs) => new Promise((resolvePromise) => {
      const child = spawn(file, args, {
        cwd,
        env: { ...process.env, ...env, NO_COLOR: '1', npm_config_update_notifier: 'false', npm_config_fund: 'false', npm_config_audit: 'false' },
        windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let cancelled = false
      job.cancel = () => { cancelled = true; killTree(child) }
      const eat = (chunk) => {
        for (const line of String(chunk).split(/\r?\n/u)) {
          const trimmed = line.trim()
          // Package deprecation notices are noise for the step review; keep
          // errors and the final "added N packages" summary.
          if (trimmed === '' || /^npm (?:warn|notice) (?:deprecated|coc|intro|support|fund|changelog)/iu.test(trimmed)) continue
          log(desk, trimmed)
        }
      }
      child.stdout.on('data', eat)
      child.stderr.on('data', eat)
      const timer = setTimeout(() => { killTree(child) }, timeoutMs)
      child.on('error', (error) => { clearTimeout(timer); resolvePromise({ code: -1, error: String(error?.message ?? error), cancelled }) })
      child.on('close', (code) => { clearTimeout(timer); resolvePromise({ code: code ?? -1, error: '', cancelled }) })
    })
    const settle = (status, exitCode, error) => {
      job.status = status
      job.exitCode = exitCode
      job.error = error
      job.finishedAt = Date.now()
      job.cancel = null
      releaseProject(root, lease.token)
      touch(desk)
    }
    void (async () => {
      try {
        const deps = await run([npmCli, 'install', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=warn'], root, INSTALL_TIMEOUT_MS)
        if (deps.cancelled) { log(desk, '◆ 已取消安装依赖'); settle('cancelled', null, ''); return }
        if (deps.code !== 0) {
          log(desk, `✖ npm install 失败（退出码 ${deps.code}）${deps.error ? `：${deps.error}` : ''}`)
          settle('failed', deps.code, deps.error || `npm install 退出码 ${deps.code}`)
          return
        }
        log(desk, `✔ 依赖安装完成 ${clockOf(job.startedAt)}`)
        if (!depsReady(root)) {
          log(desk, '✖ 安装完成但未找到 @remotion/cli，请确认 package.json 依赖')
          settle('failed', 0, '安装完成后仍未找到 @remotion/cli，请检查项目的 package.json')
          return
        }
        if (warmBrowser) {
          job.phase = 'browser'
          touch(desk)
          log(desk, '◆ 预下载渲染用浏览器（remotion browser ensure）')
          const warm = await run([join(root, REMOTION_CLI_RELATIVE), 'browser', 'ensure'], root, BROWSER_WARMUP_TIMEOUT_MS)
          if (warm.cancelled) { log(desk, '◆ 已取消（依赖已安装，浏览器未预下载）'); settle('cancelled', null, ''); return }
          if (warm.code !== 0) log(desk, `○ 浏览器预下载未完成（首次渲染时会自动下载）：${warm.error || `退出码 ${warm.code}`}`)
        }
        settle('done', 0, '')
        if (desk.projectDir !== '' && resolve(desk.projectDir) === root) {
          void ensurePreview(sessionId, true).catch(() => {})
        }
      } catch (error) {
        settle('failed', -1, String(error?.message ?? error))
      }
    })()
    return job
  }

  const cancelInstall = (sessionId) => {
    const desk = deskOf(sessionId)
    if (desk.install.status !== 'running' || desk.install.cancel === null) return false
    try { desk.install.cancel() } catch { /* the close handler settles the job */ }
    return true
  }

  /**
   * Validate a user-supplied entry point. It selects the folder that is walked
   * for the preview stamp, the change snapshot and the source outline, so an
   * absolute path or a `..` segment must never get through. Empty input means
   * the Remotion default.
   */
  const normalizeEntryPoint = (root, value) => {
    const text = typeof value === 'string' ? value.trim() : ''
    if (text === '') return 'src/index.ts'
    if (isAbsolute(text) || text.split(/[\\/]+/u).includes('..')) {
      throw new Error('entryPoint must be a file path relative to projectDir')
    }
    if (typeof root === 'string' && root.trim() !== '' && !resolve(root, text).startsWith(resolve(root) + sep)) {
      throw new Error('entryPoint must stay inside projectDir')
    }
    return text
  }

  /** Keep the studio output folder bounded; old renders are disposable. */
  const pruneOutputs = async (outDir) => {
    try {
      const entries = await readdir(outDir, { withFileTypes: true })
      const files = []
      for (const entry of entries) {
        if (!entry.isFile() || !/\.(?:png|mp4)$/iu.test(entry.name)) continue
        const info = await stat(join(outDir, entry.name))
        files.push({ path: join(outDir, entry.name), at: info.mtimeMs })
      }
      files.sort((a, b) => b.at - a.at)
      await Promise.all(files.slice(MAX_OUTPUT_FILES).map((file) => unlink(file.path).catch(() => {})))
    } catch {
      /* output pruning is best effort */
    }
  }

  /**
   * Cheap content stamp for everything that can affect a Remotion bundle.
   * Recomputed on state polls (with a short throttle) so the panel can rebuild
   * its live preview the moment the agent saves a file.
   */
  const previewStampOf = async (root, entryPoint) => {
    const entryDir = dirname(resolve(root, normalizeEntryPoint(root, entryPoint)))
    const parts = []
    const walk = async (dir, prefix) => {
      let entries
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      entries.sort((a, b) => a.name.localeCompare(b.name))
      for (const entry of entries) {
        if (entry.name === 'node_modules' || entry.name === 'out' || entry.name.startsWith('.')) continue
        const full = join(dir, entry.name)
        if (entry.isDirectory()) {
          await walk(full, prefix + entry.name + '/')
          continue
        }
        if (!/\.(?:tsx?|jsx?|css|json|mdx?|png|jpe?g|gif|svg|webp|woff2?|ttf|otf|mp3|wav|m4a|mp4|webm)$/iu.test(entry.name)) continue
        try {
          const info = await stat(full)
          parts.push(`${prefix}${entry.name}:${info.mtimeMs}:${info.size}`)
        } catch {
          /* file disappeared while walking */
        }
      }
    }
    await walk(entryDir, '')
    if (existsSync(join(root, 'public'))) await walk(join(root, 'public'), 'public/')
    for (const name of ROOT_CONFIG_FILES) {
      try {
        const info = await stat(join(root, name))
        parts.push(`@root/${name}:${info.mtimeMs}:${info.size}`)
      } catch { /* optional config file */ }
    }
    return createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 16)
  }

  /**
   * Read every text source file that can affect the composition. The map is
   * the basis for change records and for one-click rollback.
   */
  const readProjectSnapshot = async (root, entryPoint) => {
    const entryDir = dirname(resolve(root, normalizeEntryPoint(root, entryPoint)))
    const map = {}
    const walk = async (dir, prefix) => {
      let entries
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      entries.sort((a, b) => a.name.localeCompare(b.name))
      for (const entry of entries) {
        if (entry.name === 'node_modules' || entry.name === 'out' || entry.name.startsWith('.')) continue
        const full = join(dir, entry.name)
        if (entry.isDirectory()) {
          await walk(full, prefix + entry.name + '/')
          continue
        }
        if (!/\.(?:tsx?|jsx?|css|json|mdx?|html?|txt|svg)$/iu.test(entry.name)) continue
        try {
          const info = await stat(full)
          if (info.size > 512 * 1024) continue
          map[prefix + entry.name] = await readFile(full, 'utf8')
        } catch {
          /* file disappeared while walking */
        }
      }
    }
    await walk(entryDir, '')
    if (existsSync(join(root, 'public'))) await walk(join(root, 'public'), 'public/')
    for (const name of ROOT_CONFIG_FILES) {
      try {
        const info = await stat(join(root, name))
        if (info.size <= 512 * 1024) map[`@root/${name}`] = await readFile(join(root, name), 'utf8')
      } catch { /* optional config file */ }
    }
    return map
  }

  const countLines = (text) => (typeof text === 'string' && text !== '' ? text.split(/\r?\n/u).length : 0)

  const lineDiffPreview = (before, after) => {
    const a = String(before ?? '').split(/\r?\n/u)
    const b = String(after ?? '').split(/\r?\n/u)
    let start = 0
    while (start < a.length && start < b.length && a[start] === b[start]) start += 1
    let endA = a.length - 1
    let endB = b.length - 1
    while (endA >= start && endB >= start && a[endA] === b[endB]) { endA -= 1; endB -= 1 }
    const removed = a.slice(start, endA + 1)
    const added = b.slice(start, endB + 1)
    const lines = []
    for (const line of removed.slice(0, 4)) lines.push(`- ${line}`)
    if (removed.length > 4) lines.push(`- …（另 ${removed.length - 4} 行）`)
    for (const line of added.slice(0, 4)) lines.push(`+ ${line}`)
    if (added.length > 4) lines.push(`+ …（另 ${added.length - 4} 行）`)
    return lines.join('\n').slice(0, 1600)
  }

  const diffSnapshots = (before, after) => {
    const files = []
    const paths = new Set([...Object.keys(before), ...Object.keys(after)])
    for (const path of [...paths].sort()) {
      const oldText = before[path]
      const newText = after[path]
      if (oldText === newText) continue
      files.push({
        path,
        status: oldText === undefined ? 'added' : newText === undefined ? 'deleted' : 'modified',
        beforeLines: countLines(oldText),
        afterLines: countLines(newText),
        preview: oldText === undefined || newText === undefined ? '' : lineDiffPreview(oldText, newText),
      })
    }
    return files
  }

  const recordChange = (desk, files, before, after, note) => {
    desk.changeSeq += 1
    // Store only files that actually changed. Keeping whole-project snapshots
    // for 20 revisions can otherwise retain hundreds of MB for a large project.
    const changedPaths = new Set(files.map((file) => file.path))
    const pick = (snapshot) => Object.fromEntries([...changedPaths].filter((path) => Object.prototype.hasOwnProperty.call(snapshot, path)).map((path) => [path, snapshot[path]]))
    const compactBefore = pick(before)
    const compactAfter = pick(after)
    const estimatedBytes = JSON.stringify({ compactBefore, compactAfter }).length
    if (estimatedBytes > MAX_CHANGE_SNAPSHOT_BYTES) {
      log(desk, `◆ 代码变更 ${files.length} 个文件（快照过大，未保存回滚副本）`)
      desk.approvedForExport = false
      setPhase(desk, 'iterating')
      touch(desk)
      return null
    }
    const change = {
      id: `c${desk.changeSeq}`,
      at: Date.now(),
      time: new Date().toLocaleTimeString(),
      note: note ?? '',
      files,
      before: compactBefore,
      after: compactAfter,
    }
    desk.changes.unshift(change)
    if (desk.changes.length > 20) desk.changes.length = 20
    desk.approvedForExport = false
    setPhase(desk, 'iterating')
    touch(desk)
    const names = files.slice(0, 3).map((item) => item.path).join('、')
    log(desk, `◆ 代码变更 ${files.length} 个文件${names === '' ? '' : `：${names}`}${files.length > 3 ? '…' : ''}`)
    return change
  }

  /** Restore the snapshot that existed before a recorded change. */
  const revertChange = async (sessionId, changeId) => {
    const desk = deskOf(sessionId)
    if (desk.busy !== null) throw new Error(`another operation is running (${desk.busy})`)
    const index = desk.changes.findIndex((item) => item.id === changeId)
    if (index < 0) throw new Error('change not found')
    const change = desk.changes[index]
    const { root: checkedRoot } = await checkProject(desk.projectDir)
    const lease = acquireProject(checkedRoot, sessionId, 'revert')
    if (!lease.ok) throw new Error(lease.holder === sessionId ? '预览或渲染正在运行，请稍后再回滚' : '项目正在被另一个对话使用，请稍后再试')
    try {
      const entryPoint = normalizeEntryPoint(checkedRoot, desk.entryPoint)
      const entryDir = dirname(resolve(checkedRoot, entryPoint))
      const target = change.before
      const current = change.after
      // Only files this change itself recorded as new may be removed; a sparse
      // snapshot must never turn into "everything else was just added".
      const addedByChange = new Set(change.files.filter((file) => file.status === 'added').map((file) => file.path))
      const pathOf = (relative) => {
        if (relative.startsWith('@root/')) return join(checkedRoot, relative.slice('@root/'.length))
        if (relative.startsWith('public/')) return join(checkedRoot, relative)
        return join(entryDir, relative)
      }
      for (const [relative, text] of Object.entries(target)) {
        const filePath = pathOf(relative)
        await mkdir(dirname(filePath), { recursive: true })
        await writeFile(filePath, text, 'utf8')
      }
      for (const relative of Object.keys(current)) {
        if (Object.prototype.hasOwnProperty.call(target, relative)) continue
        if (!addedByChange.has(relative)) continue
        try { await unlink(pathOf(relative)) } catch { /* already gone */ }
      }
      desk.changes = desk.changes.slice(index + 1)
      // `target` only holds the files this change touched. The desk needs the
      // full project snapshot back, or the next build would diff against a
      // sparse map and record every other file as newly added.
      desk.snapshot = await readProjectSnapshot(checkedRoot, entryPoint)
      desk.approvedForExport = false
      setPhase(desk, 'draft')
      log(desk, `◆ 已回滚到「${change.time}」变更之前`)
      touch(desk)
      return { changeId, files: change.files.length }
    } finally {
      releaseProject(checkedRoot, lease.token)
    }
  }

  /** Build the browser bundle used by the live preview iframe. */
  const ensurePreview = async (sessionId, force = false) => {
    const desk = deskOf(sessionId)
    const preview = desk.preview
    if (typeof desk.projectDir !== 'string' || desk.projectDir.trim() === '') return null

    // Capture the desk generation before the first await: assignProject bumps
    // it, so every stage below can tell that the project was switched midway
    // and must not write stale state (or a stale snapshot) onto the new desk.
    const epoch = preview.epoch
    let root
    let entryPoint
    let stamp
    try {
      ({ root } = await checkProject(desk.projectDir))
      entryPoint = normalizeEntryPoint(root, desk.entryPoint)
      stamp = await previewStampOf(root, entryPoint)
    } catch (error) {
      if (preview.epoch !== epoch) return preview
      // A bad project must become an explicit error state, never a permanent
      // "preparing preview" spinner. Keep the error until the directory/stamp
      // changes or the user presses rebuild.
      preview.status = 'error'
      preview.progress = 0
      preview.error = String(error?.message ?? error)
      preview.lockedBy = null
      preview.buildPromise = undefined
      touch(desk)
      return preview
    }
    if (preview.epoch !== epoch) return preview

    if (force === false) {
      if (preview.status === 'ready' && preview.stamp === stamp) return preview
      // A broken project should not trigger a webpack build on every poll.
      if (preview.status === 'error' && preview.lastStamp === stamp) return preview
    }
    // Do not start a second build for the same project. `buildPromise` is a
    // token here, not the promise itself; force does not bypass a live build.
    if (preview.buildPromise !== undefined) return preview

    const lease = acquireProject(root, sessionId, 'preview')
    if (!lease.ok) {
      if (preview.status !== 'locked' || preview.lockedBy !== lease.holder) {
        preview.status = 'locked'
        preview.lockedBy = lease.holder
        preview.error = null
        touch(desk)
      }
      return preview
    }

    const previousStamp = preview.stamp
    const stampChanged = previousStamp !== '' && previousStamp !== stamp
    try {
      const nextSnapshot = await readProjectSnapshot(root, entryPoint)
      // The project may have been switched while the sources were being read;
      // a snapshot of the old project must never land on the new desk.
      if (preview.epoch !== epoch) { releaseProject(root, lease.token); return preview }
      if (desk.snapshot === null) {
        desk.snapshot = nextSnapshot
      } else if (stampChanged) {
        const files = diffSnapshots(desk.snapshot, nextSnapshot)
        if (files.length > 0) recordChange(desk, files, desk.snapshot, nextSnapshot, '')
        desk.snapshot = nextSnapshot
      }
    } catch {
      /* snapshot is best effort; never block a build */
    }
    if (preview.epoch !== epoch) { releaseProject(root, lease.token); return preview }

    preview.status = 'building'
    preview.progress = 0
    preview.error = null
    preview.lockedBy = null
    preview.lastStamp = stamp
    const buildToken = Symbol('preview-build')
    preview.buildPromise = buildToken
    touch(desk)
    log(desk, '◆ 编译实时预览…')
    const started = Date.now()
    void (async () => {
      let tempDir = ''
      try {
        const projectRequire = createRequire(join(root, 'package.json'))
        const bundler = projectRequire('@remotion/bundler')
        const outDir = join(root, '.milkyfrog-remotion', 'preview')
        tempDir = join(root, '.milkyfrog-remotion', `preview-build-${Date.now()}-${Math.random().toString(36).slice(2)}`)
        await rm(tempDir, { recursive: true, force: true })
        await mkdir(tempDir, { recursive: true })
        await bundler.bundle({
          entryPoint: join(root, entryPoint),
          outDir: tempDir,
          enableCaching: true,
          onProgress: (value) => {
            if (preview.epoch !== epoch) return
            const next = Math.max(0, Math.min(100, Math.round(Number(value) || 0)))
            if (next !== preview.progress) {
              preview.progress = next
              touch(desk)
            }
          },
        })
        if (preview.epoch !== epoch) return
        // Swap directories only after a successful build so a failed build
        // leaves the previous preview intact.
        await rm(outDir, { recursive: true, force: true })
        await rename(tempDir, outDir)
        tempDir = ''
        preview.status = 'ready'
        preview.progress = 100
        preview.version += 1
        preview.dir = outDir
        preview.token = randomBytes(18).toString('base64url')
        preview.stamp = stamp
        preview.builtAt = Date.now()
        preview.error = null
        if (desk.phase === 'draft') setPhase(desk, 'preview_ready')
        log(desk, `✔ 实时预览已就绪 ${Math.round((Date.now() - started) / 1000)}s`)
      } catch (error) {
        if (preview.epoch === epoch) {
          preview.status = 'error'
          preview.progress = 0
          preview.error = String(error?.message ?? error)
          log(desk, `✘ 实时预览编译失败：${preview.error}`)
        }
      } finally {
        if (tempDir !== '') await rm(tempDir, { recursive: true, force: true }).catch(() => {})
        if (preview.buildPromise === buildToken) preview.buildPromise = undefined
        releaseProject(root, lease.token)
        if (preview.epoch === epoch) touch(desk)
      }
    })()
    return preview
  }

  /** HTML shell that boots the Remotion bundle inside the workbench iframe. */
  const previewPage = (sessionId, compositionId, version = 0, bundleSource = '', token = '') => {
    const safeSession = encodeURIComponent(sessionId)
    const compLiteral = JSON.stringify(String(compositionId ?? '')).replace(/</gu, '\\u003c')
    const baseLiteral = JSON.stringify(`${API}/preview/public/${safeSession}/${encodeURIComponent(token)}`).replace(/</gu, '\\u003c')
    // A sandboxed iframe (allow-scripts only) has an opaque origin and cannot
    // read the DSH auth cookie. Inline the bundle so the preview never needs a
    // credentialed subresource fetch from inside the sandbox.
    const bundleLiteral = String(bundleSource).replace(/<\/script/giu, '<\\/script')
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<style>
  html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:transparent;}
  #video-container{position:absolute;left:0;top:0;transform-origin:top left;}
  #video-container > div{display:block !important;}
  #rms-preview-msg{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font:12px/1.6 'Cascadia Code',Consolas,monospace;color:#8d96c7;text-align:center;white-space:pre-wrap;}
</style>
</head>
<body>
<div id="video-container"></div>
<div id="explainer-container" style="display:none"></div>
<div id="rms-preview-msg">正在准备实时预览…</div>
<script>
// sandboxed iframe (allow-scripts only) has no localStorage; Remotion's
// timeline hooks probe it, so provide a harmless in-memory shim.
(function(){
  function memoryStorage(){var data=Object.create(null);return{getItem:function(k){return Object.prototype.hasOwnProperty.call(data,k)?data[k]:null},setItem:function(k,v){data[k]=String(v)},removeItem:function(k){delete data[k]},clear:function(){data=Object.create(null)},key:function(i){return Object.keys(data)[i]||null},get length(){return Object.keys(data).length}};}
  try { void window.localStorage; } catch (error) {
    try { Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return memoryStorage(); } }); } catch (_) {}
  }
  try { void window.sessionStorage; } catch (error) {
    try { Object.defineProperty(window, 'sessionStorage', { configurable: true, get: function () { return memoryStorage(); } }); } catch (_) {}
  }
})();
</script>
<script>window.remotion_numberOfAudioTags=0;window.remotion_audioEnabled=false;window.remotion_staticBase=${baseLiteral};</script>
<script>${bundleLiteral}</script>
<script>
(async function(){
  var wanted = ${compLiteral};
  var msg = document.getElementById('rms-preview-msg');
  function report(extra){
    try { parent.postMessage(Object.assign({type:'rms-preview-state'}, extra), '*'); } catch(e) {}
  }
  try {
    window.remotion_setBundleMode({type:'evaluation'});
    await new Promise(function(r){ setTimeout(r, 400); });
    var comps = await window.getStaticCompositions();
    if (!comps || comps.length === 0) throw new Error('工程里没有注册任何 Composition');
    var c = comps.filter(function(item){ return item.id === wanted; })[0] || comps[0];
    window.__previewInfo = {id:c.id,width:c.width,height:c.height,fps:c.fps,duration:c.durationInFrames,props:c.props||{}};
    window.remotion_setBundleMode({type:'composition',compositionName:c.id,props:c.props||{},compositionDurationInFrames:c.durationInFrames,compositionFps:c.fps,compositionHeight:c.height,compositionWidth:c.width});
    await new Promise(function(r){ setTimeout(r, 500); });
    var vc = document.getElementById('video-container');
    function fit(){
      var inner = vc.firstElementChild;
      if(!inner) return;
      var scale = Math.min(window.innerWidth/c.width, window.innerHeight/c.height);
      inner.style.transform = 'scale('+scale+')';
      inner.style.transformOrigin = 'top left';
      vc.style.left = ((window.innerWidth - c.width*scale)/2)+'px';
      vc.style.top = ((window.innerHeight - c.height*scale)/2)+'px';
    }
    fit();
    window.addEventListener('resize', fit);
    var frame=0, playing=false, last=performance.now(), acc=0, busy=false, startedAt=performance.now(), lastReport=0;
    function seek(f){
      frame = Math.max(0, Math.min(c.durationInFrames-1, Math.round(Number(f)||0)));
      playing = false;
      last = performance.now(); acc = 0;
      try { window.remotion_setFrame(frame, c.id); } catch(e) {}
      report({frame:frame, playing:false, info:window.__previewInfo});
    }
    window.__previewControl = {
      play:function(){ if(frame>=c.durationInFrames-1) frame=0; playing=true; last=performance.now(); acc=0; report({frame:frame,playing:true,info:window.__previewInfo}); },
      pause:function(){ playing=false; report({frame:frame,playing:false,info:window.__previewInfo}); },
      seek:seek,
      info:function(){ return window.__previewInfo; },
      state:function(){ return {frame:frame, playing:playing}; }
    };
    window.addEventListener('message', function(event){
      if (event.source !== window.parent) return;
      var data = event.data || {};
      if (data.type !== 'rms-preview') return;
      if (data.action === 'play') window.__previewControl.play();
      else if (data.action === 'pause') window.__previewControl.pause();
      else if (data.action === 'seek') seek(data.frame);
    });
    async function loop(now){
      if (playing && !busy) {
        var spf = 1000/c.fps;
        acc += now-last;
        if (acc >= spf) {
          var steps = Math.floor(acc/spf); acc -= steps*spf;
          if (frame + steps >= c.durationInFrames) {
            frame = c.durationInFrames - 1;
            playing = false;
            report({frame:frame, playing:false, info:window.__previewInfo, ended:true});
          } else {
            frame = frame + steps;
          }
          busy = true;
          try { await window.remotion_setFrame(frame, c.id); } catch(e) {}
          busy = false;
        }
      }
      last = now;
      if (now - lastReport > 200) { lastReport = now; report({frame:frame, playing:playing}); }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
    msg.parentNode && msg.parentNode.removeChild(msg);
    window.__previewReady = true;
    report({frame:frame, playing:playing, info:window.__previewInfo, ready:true, startedAt:startedAt});
  } catch(e) {
    window.__previewError = String(e && e.stack || e);
    if (msg) msg.textContent = '实时预览启动失败\\n' + String(e && e.message || e);
    report({error:String(e && e.message || e)});
  }
})();
</script>
</body>
</html>`
  }

  const renderStill = async (sessionId, input) => {
    const desk = deskOf(sessionId)
    if (desk.busy !== null) throw new Error(`another render is running (${desk.busy})`)
    const { root, cli } = await checkProject(input.projectDir ?? desk.projectDir)
    if (desk.busy !== null) throw new Error(`another render is running (${desk.busy})`)
    if (desk.projectDir !== root && !assignProject(desk, root)) throw new Error('another operation is running; cannot switch project now')
    const lease = acquireProject(root, sessionId, 'frame')
    if (!lease.ok) throw new Error(lease.holder === sessionId ? '实时预览正在编译，请稍候再渲染' : '项目正在被另一个对话使用，请稍后再试')
    if (desk.busy !== null) { releaseProject(root, lease.token); throw new Error(`another render is running (${desk.busy})`) }
    const compositionId = String(input.compositionId ?? desk.compositionId ?? '').trim()
    if (compositionId === '') { releaseProject(root, lease.token); throw new Error('compositionId is required') }
    let entryPoint
    try { entryPoint = normalizeEntryPoint(root, input.entryPoint ?? desk.entryPoint) } catch (error) { releaseProject(root, lease.token); throw error }
    const frame = Number.isFinite(Number(input.frame)) ? Math.max(0, Math.trunc(Number(input.frame))) : desk.frameIndex
    const outDir = join(root, 'out', 'studio')
    const outPath = join(outDir, `frame-${Date.now()}.png`)
    desk.projectDir = root
    desk.compositionId = compositionId
    desk.entryPoint = entryPoint
    desk.frameIndex = frame
    desk.busy = 'frame'
    desk.error = null
    if (desk.phase === 'empty') setPhase(desk, 'draft')
    touch(desk)
    log(desk, `▶ still ${compositionId} frame=${frame}`)
    const started = Date.now()
    try {
      await mkdir(outDir, { recursive: true })
      await pruneOutputs(outDir)
      await runCli(desk, [
        cli, 'still', join(root, entryPoint), compositionId, outPath, '--frame', String(frame), '--log', 'info',
      ], root, 5 * 60 * 1000)
      const info = await stat(outPath)
      if (info.size === 0) throw new Error('render produced an empty file')
      desk.frame = { path: outPath, at: Date.now(), bytes: info.size }
      log(desk, `✔ frame ready ${Math.round((Date.now() - started) / 1000)}s · ${(info.size / 1024).toFixed(1)} KB`)
      return { outputPath: outPath, durationMs: Date.now() - started }
    } catch (error) {
      desk.error = String(error?.message ?? error)
      log(desk, `✘ ${desk.error}`)
      throw error
    } finally {
      desk.busy = null
      releaseProject(root, lease.token)
      touch(desk)
    }
  }

  const renderVideo = async (sessionId, input) => {
    const desk = deskOf(sessionId)
    if (desk.busy !== null) throw new Error(`another render is running (${desk.busy})`)
    const { root, cli } = await checkProject(input.projectDir ?? desk.projectDir)
    if (desk.busy !== null) throw new Error(`another render is running (${desk.busy})`)
    if (desk.projectDir !== root && !assignProject(desk, root)) throw new Error('another operation is running; cannot switch project now')
    if (desk.approvedForExport !== true) throw new Error('导出未获确认：请先在 MilkyFrog-Remotion 的审查页确认导出')
    const lease = acquireProject(root, sessionId, 'video')
    if (!lease.ok) throw new Error(lease.holder === sessionId ? '实时预览正在编译，请稍候再导出' : '项目正在被另一个对话使用，请稍后再试')
    if (desk.busy !== null) { releaseProject(root, lease.token); throw new Error(`another render is running (${desk.busy})`) }
    const compositionId = String(input.compositionId ?? desk.compositionId ?? '').trim()
    if (compositionId === '') { releaseProject(root, lease.token); throw new Error('compositionId is required') }
    let entryPoint
    try { entryPoint = normalizeEntryPoint(root, input.entryPoint ?? desk.entryPoint) } catch (error) { releaseProject(root, lease.token); throw error }
    const outDir = join(root, 'out', 'studio')
    const outPath = join(outDir, `video-${Date.now()}.mp4`)
    desk.projectDir = root
    desk.compositionId = compositionId
    desk.entryPoint = entryPoint
    desk.busy = 'video'
    desk.error = null
    setPhase(desk, 'rendering')
    touch(desk)
    log(desk, `▶ render ${compositionId}`)
    const started = Date.now()
    try {
      await mkdir(outDir, { recursive: true })
      await pruneOutputs(outDir)
      await runCli(desk, [
        cli, 'render', join(root, entryPoint), compositionId, outPath, '--log', 'info',
      ], root, 20 * 60 * 1000)
      const info = await stat(outPath)
      if (info.size === 0) throw new Error('render produced an empty file')
      desk.video = { path: outPath, at: Date.now(), bytes: info.size }
      setPhase(desk, 'done')
      log(desk, `✔ video ready ${Math.round((Date.now() - started) / 1000)}s · ${(info.size / 1024 / 1024).toFixed(1)} MB`)
      return { outputPath: outPath, durationMs: Date.now() - started }
    } catch (error) {
      desk.error = String(error?.message ?? error)
      setPhase(desk, 'approved')
      log(desk, `✘ ${desk.error}`)
      throw error
    } finally {
      desk.busy = null
      releaseProject(root, lease.token)
      touch(desk)
    }
  }

  const approveExport = (sessionId) => {
    const desk = deskOf(sessionId)
    if (desk.projectDir === '') throw new Error('请先绑定项目目录')
    if (desk.busy !== null) throw new Error(`当前有任务运行中（${desk.busy}），请稍后再确认导出`)
    if (desk.preview.status !== 'ready' || desk.preview.error !== null) {
      throw new Error('实时预览尚未就绪或存在错误，请修复预览后再确认导出')
    }
    desk.approvedForExport = true
    setPhase(desk, 'approved')
    log(desk, '◆ 用户已确认导出成片')
    touch(desk)
    return { approved: true }
  }

  const stateOf = (sessionId) => {
    const desk = deskOf(sessionId)
    const stamp = (record) => (record === null ? null : `${API}/file?sessionId=${encodeURIComponent(sessionId)}&kind=${record === desk.frame ? 'frame' : 'video'}&v=${record.at}`)
    const agentStatus = (() => {
      try { return ctx.agents.get(sessionId)?.status ?? 'idle' } catch { return 'unknown' }
    })()
    if (agentStatus === 'idle' && desk.agentRequestAt > 0 && Date.now() - desk.agentRequestAt > 10000) {
      desk.agentRequestAt = 0
      desk.agentRequestText = ''
    }
    return {
      projectDir: desk.projectDir,
      compositionId: desk.compositionId,
      entryPoint: desk.entryPoint,
      frameIndex: desk.frameIndex,
      busy: desk.busy,
      agentStatus,
      agentRequestAt: desk.agentRequestAt,
      agentRequestText: desk.agentRequestText,
      error: desk.error,
      phase: desk.phase,
      approvedForExport: desk.approvedForExport,
      lock: lockOf(desk, sessionId),
      changes: desk.changes.map((change) => ({
        id: change.id,
        time: change.time,
        at: change.at,
        note: change.note,
        files: change.files,
        preview: change.files.find((file) => file.preview !== '')?.preview ?? '',
      })),
      frame: desk.frame === null ? null : { url: stamp(desk.frame), at: desk.frame.at, bytes: desk.frame.bytes },
      video: desk.video === null ? null : { url: stamp(desk.video), at: desk.video.at, bytes: desk.video.bytes },
      preview: {
        status: desk.preview.status,
        progress: desk.preview.progress,
        version: desk.preview.version,
        builtAt: desk.preview.builtAt,
        error: desk.preview.error,
        lockedBy: desk.preview.lockedBy,
      },
      deps: {
        ready: desk.projectDir !== '' && depsReady(resolve(desk.projectDir)),
        install: {
          status: desk.install.status,
          phase: desk.install.phase,
          startedAt: desk.install.startedAt,
          finishedAt: desk.install.finishedAt,
          exitCode: desk.install.exitCode,
          error: desk.install.error,
        },
      },
      logs: desk.logs.slice(-80),
      updatedAt: desk.updatedAt,
    }
  }

  const fileOf = (sessionId, kind) => {
    const desk = deskOf(sessionId)
    if (kind === 'video') return desk.video?.path
    return desk.frame?.path
  }

  /**
   * Read composition metadata straight from the project's Root file so the
   * panel can size its canvas and its frame slider without a browser boot.
   */
  const metaOf = async (projectDir, entryPoint = 'src/index.ts') => {
    if (typeof projectDir !== 'string' || projectDir.trim() === '') return { ok: false, error: 'project dir is empty' }
    if (!isAbsolute(projectDir)) return { ok: false, error: 'project dir must be absolute' }
    const root = resolve(projectDir)
    let entry
    try { entry = normalizeEntryPoint(root, entryPoint) } catch (error) { return { ok: false, error: String(error?.message ?? error) } }
    const entryDir = dirname(resolve(root, entry))
    const candidates = [
      join(entryDir, 'Root.tsx'),
      join(entryDir, 'Root.jsx'),
      join(root, 'src', 'Root.tsx'),
      join(root, 'Root.tsx'),
    ]
    const found = candidates.find((file) => existsSync(file))
    if (found === undefined) return { ok: false, error: 'Root file not found next to the entry point' }
    let source = ''
    try {
      source = await readFile(found, 'utf8')
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
    const constants = new Map()
    for (const item of source.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(-?\d+(?:\.\d+)?)/gu)) {
      constants.set(item[1], item[2])
    }
    const compositions = []
    const warnings = []
    for (const match of source.matchAll(/<Composition\b([\s\S]*?)\/>/gu)) {
      const attrs = {}
      for (const item of match[1].matchAll(/([A-Za-z_][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*([^}]*?)\s*\})/gu)) {
        attrs[item[1]] = item[2] ?? item[3] ?? item[4]
      }
      const id = typeof attrs.id === 'string' ? attrs.id : ''
      if (id === '') continue
      const toInt = (value) => {
        const raw = String(value ?? '').trim()
        const resolved = constants.get(raw) ?? raw
        const n = Number.parseInt(resolved, 10)
        return Number.isFinite(n) && n > 0 ? n : null
      }
      for (const [key, value] of Object.entries(attrs)) {
        if (['id', 'component'].includes(key)) continue
        const raw = String(value ?? '').trim()
        if (/^\d+$/u.test(raw) || constants.has(raw)) continue
        if (raw !== '') warnings.push(`${id}.${key} 不是字面量，按页面实际值为准`)
      }
      compositions.push({
        id,
        width: toInt(attrs.width),
        height: toInt(attrs.height),
        fps: toInt(attrs.fps),
        durationInFrames: toInt(attrs.durationInFrames),
        component: typeof attrs.component === 'string' ? attrs.component : null,
      })
    }
    return { ok: true, file: found, compositions, warnings: [...new Set(warnings)] }
  }

  const lockOf = (desk, sessionId) => {
    if (desk.projectDir === '') return null
    const holder = projectLocks.get(resolve(desk.projectDir))
    return holder === undefined ? null : { sessionId: holder.sessionId, kind: holder.kind, own: holder.sessionId === sessionId }
  }

  const ensureDataLayout = async () => {
    await mkdir(USER_PROMPTS_DIR, { recursive: true })
    if (!existsSync(SETTINGS_FILE)) {
      await writeFile(SETTINGS_FILE, JSON.stringify({
        schemaVersion: DATA_SCHEMA_VERSION,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }, null, 2), 'utf8')
      return
    }
    try {
      const settings = JSON.parse(await readFile(SETTINGS_FILE, 'utf8'))
      if (Number(settings?.schemaVersion ?? 0) >= DATA_SCHEMA_VERSION) return
      await writeFile(SETTINGS_FILE, JSON.stringify({
        ...settings,
        schemaVersion: DATA_SCHEMA_VERSION,
        updatedAt: new Date().toISOString(),
      }, null, 2), 'utf8')
    } catch {
      await writeFile(SETTINGS_FILE, JSON.stringify({
        schemaVersion: DATA_SCHEMA_VERSION,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }, null, 2), 'utf8')
    }
  }

  const promptTitle = (filename) => filename.replace(/^\d+[-_.]\s*/u, '').replace(/\.(md|txt)$/iu, '')

  const readPromptCollection = async (dir, source) => {
    let entries = []
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return []
    }
    const files = entries
      .filter((entry) => entry.isFile() && /\.(md|txt)$/iu.test(entry.name))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, 'zh-CN'))
    const docs = []
    for (const filename of files) {
      try {
        const content = await readFile(join(dir, filename), 'utf8')
        docs.push({
          id: `${source}:${filename}`,
          filename,
          title: promptTitle(filename),
          content,
          source,
          readOnly: source !== 'user',
        })
      } catch {
        // Skip unreadable files; the library should still load.
      }
    }
    return docs
  }

  const listPromptDocs = async () => {
    await ensureDataLayout()
    const [builtin, user] = await Promise.all([
      readPromptCollection(PROMPTS_DIR, 'builtin'),
      readPromptCollection(USER_PROMPTS_DIR, 'user'),
    ])
    return [...builtin, ...user]
  }

  const importPromptDoc = async (input) => {
    await ensureDataLayout()
    const filename = basename(String(input?.filename ?? '').trim())
    if (filename === '' || !/\.(md|txt)$/iu.test(filename)) throw new Error('只支持 .md / .txt 提示词文件')
    if (!/^[^<>:"/\\|?*\u0000-\u001f]+$/u.test(filename)) throw new Error('文件名不合法')
    const content = String(input?.content ?? '')
    if (content.trim() === '') throw new Error('文件内容为空')
    if (Buffer.byteLength(content, 'utf8') > MAX_PROMPT_BYTES) throw new Error('文件过大（最大 512 KB）')
    const target = join(USER_PROMPTS_DIR, filename)
    await writeFile(target, content, 'utf8')
    return {
      id: `user:${filename}`,
      filename,
      title: promptTitle(filename),
      content,
      source: 'user',
      readOnly: false,
    }
  }

  const deletePromptDoc = async (id) => {
    await ensureDataLayout()
    const raw = String(id ?? '')
    // Only the user library is writable; builtin docs carry a `builtin:` id.
    if (!raw.startsWith('user:')) throw new Error('内置提示词不可删除')
    const filename = basename(raw.slice(5))
    if (filename === '' || !/\.(md|txt)$/iu.test(filename)) throw new Error('只能删除用户提示词')
    const target = join(USER_PROMPTS_DIR, filename)
    await unlink(target)
    return { deleted: true, filename }
  }

  const listTemplates = () => TEMPLATES.map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description,
    width: item.width,
    height: item.height,
    durationInFrames: item.durationInFrames,
  }))

  const createProject = async (sessionId, input) => {
    const desk = deskOf(sessionId)
    const template = TEMPLATES.find((item) => item.id === input.templateId)
    if (template === undefined) throw new Error('未知项目模板')
    const parent = String(input.parentDir ?? '').trim()
    if (parent === '' || !isAbsolute(parent)) throw new Error('父目录必须是绝对路径')
    const rawName = String(input.name ?? '').trim()
    if (rawName === '') throw new Error('项目名称不能为空')
    const name = rawName.replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '-').replace(/[. ]+$/gu, '').slice(0, 80)
    if (name === '') throw new Error('项目名称不合法')
    const projectDir = join(parent, name)
    if (existsSync(projectDir)) {
      let existing = []
      try { existing = await readdir(projectDir) } catch { /* ignore */ }
      if (existing.length > 0) throw new Error(`目录已存在且不为空：${projectDir}`)
    }
    await mkdir(join(projectDir, 'src'), { recursive: true })
    await mkdir(join(projectDir, 'public'), { recursive: true })
    for (const [relative, content] of Object.entries(template.files)) {
      const target = join(projectDir, ...relative.split('/'))
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, content, 'utf8')
    }
    await writeFile(join(projectDir, 'milkyfrog.project.json'), JSON.stringify({
      schemaVersion: DATA_SCHEMA_VERSION,
      product: 'MilkyFrog-Remotion',
      name,
      templateId: template.id,
      createdAt: new Date().toISOString(),
      entryPoint: 'src/index.ts',
      compositionId: template.id,
      video: {
        width: template.width,
        height: template.height,
        fps: 30,
        durationInFrames: template.durationInFrames,
      },
    }, null, 2), 'utf8')
    const warnings = []
    // Every project gets its own real `node_modules`; sharing one via a
    // junction looked faster but let project A's extra packages leak into B.
    // The panel starts `npm install` right after creation (POST /project/install).
    if (!depsReady(projectDir)) warnings.push('项目已创建，依赖尚未安装')
    log(desk, `◆ 新建项目 ${name}（模板：${template.title}）`)
    touch(desk)
    return { projectDir, templateId: template.id, files: [...Object.keys(template.files), 'milkyfrog.project.json'], warnings, needsInstall: !depsReady(projectDir) }
  }

  const historyOf = async (sessionId) => {
    const desk = deskOf(sessionId)
    if (desk.projectDir === '') return []
    const dir = join(resolve(desk.projectDir), 'out', 'studio')
    let entries = []
    try { entries = await readdir(dir, { withFileTypes: true }) } catch { return [] }
    const list = []
    for (const entry of entries) {
      if (!entry.isFile() || !/\.(?:png|mp4)$/iu.test(entry.name)) continue
      try {
        const info = await stat(join(dir, entry.name))
        list.push({
          name: entry.name,
          kind: entry.name.toLowerCase().endsWith('.mp4') ? 'video' : 'frame',
          bytes: info.size,
          at: info.mtimeMs,
          url: `${API}/output?sessionId=${encodeURIComponent(sessionId)}&name=${encodeURIComponent(entry.name)}`,
        })
      } catch { /* file disappeared */ }
    }
    return list.sort((a, b) => b.at - a.at)
  }

  const outputPathOf = (desk, name) => {
    const file = basename(String(name ?? ''))
    if (file === '' || file !== String(name ?? '') || !/\.(?:png|mp4)$/iu.test(file)) throw new Error('invalid output name')
    return join(resolve(desk.projectDir), 'out', 'studio', file)
  }

  const listAssets = async (sessionId) => {
    const desk = deskOf(sessionId)
    if (desk.projectDir === '') return []
    const publicDir = join(resolve(desk.projectDir), 'public')
    const assets = []
    const walk = async (dir, prefix) => {
      let entries = []
      try { entries = await readdir(dir, { withFileTypes: true }) } catch { return }
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue
        const full = join(dir, entry.name)
        if (entry.isDirectory()) { await walk(full, `${prefix}${entry.name}/`); continue }
        if (!entry.isFile()) continue
        try {
          const info = await stat(full)
          assets.push({ name: `${prefix}${entry.name}`, bytes: info.size, url: `${API}/asset?sessionId=${encodeURIComponent(sessionId)}&path=${encodeURIComponent(`${prefix}${entry.name}`)}` })
        } catch { /* skip */ }
      }
    }
    await walk(publicDir, '')
    return assets.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  }

  const uploadAsset = async (sessionId, input) => {
    const desk = deskOf(sessionId)
    if (desk.projectDir === '') throw new Error('请先绑定项目目录')
    const filename = basename(String(input.filename ?? '').trim())
    if (filename === '' || !/^[^<>:"/\\|?*\u0000-\u001f]+$/u.test(filename)) throw new Error('文件名不合法')
    const data = String(input.data ?? '')
    const base64 = data.includes(',') ? data.slice(data.indexOf(',') + 1) : data
    if (base64 === '') throw new Error('文件内容为空')
    const buffer = Buffer.from(base64, 'base64')
    if (buffer.length > MAX_ASSET_BYTES) throw new Error(`文件过大（最大 ${Math.round(MAX_ASSET_BYTES / 1024 / 1024)} MB）`)
    const publicDir = join(resolve(desk.projectDir), 'public')
    await mkdir(publicDir, { recursive: true })
    await writeFile(join(publicDir, filename), buffer)
    log(desk, `◆ 素材已上传：${filename}`)
    touch(desk)
    return { name: filename, bytes: buffer.length }
  }

  const deleteAsset = async (sessionId, relative) => {
    const desk = deskOf(sessionId)
    if (desk.projectDir === '') throw new Error('请先绑定项目目录')
    const publicDir = join(resolve(desk.projectDir), 'public')
    const target = resolve(join(publicDir, String(relative ?? '')))
    if (target !== publicDir && !target.startsWith(publicDir + sep)) throw new Error('invalid asset path')
    await unlink(target)
    log(desk, `◆ 素材已删除：${relative}`)
    touch(desk)
    return { deleted: true }
  }

  const loadTypeScript = (projectRoot) => {
    for (const base of [join(projectRoot, 'package.json'), import.meta.url]) {
      try {
        const requireFrom = createRequire(base)
        const ts = requireFrom('typescript')
        if (ts && typeof ts.createSourceFile === 'function') return ts
      } catch { /* try next resolver */ }
    }
    return null
  }

  /**
   * Rewrite the `from` / `durationInFrames` attributes of one opening tag.
   * `from` is given as an absolute frame and converted back to the tag's own
   * reference frame (`relativeTo`); it may not move before that reference.
   */
  const rewriteSceneTag = (tagText, from, durationInFrames, relativeTo = 0) => {
    const base = Number.isFinite(relativeTo) ? relativeTo : 0
    const values = []
    for (const key of ['from', 'durationInFrames']) {
      const value = Number(key === 'from' ? from : durationInFrames)
      if (!Number.isFinite(value) || value < 0) continue
      values.push([key, key === 'from' ? Math.round(value - base) : Math.round(value)])
    }
    for (const [key, value] of values) {
      if (value < 0) throw new Error('场景起点不能早于父级场景的起点')
    }
    let next = tagText
    for (const [key, value] of values) {
      const re = new RegExp(`\\b${key}\\s*=\\s*(?:"[^"]*"|'[^']*'|\\{[^}]*\\})`, 'u')
      if (re.test(next)) next = next.replace(re, `${key}={${value}}`)
      // Keep self-closing tags valid: insert before the `/`, not before the `>`.
      else if (/\/>$/u.test(next)) next = next.replace(/\s*\/>$/u, ` ${key}={${value}} />`)
      else next = next.replace(/>$/u, ` ${key}={${value}}>`)
    }
    return next
  }

  const parseSequenceScenes = (source, filePath, projectRoot, frameContext = {}) => {
    const { fps, durationInFrames: compositionDuration } = frameContext
    const ts = loadTypeScript(projectRoot)
    if (ts === null) return { ok: false, error: 'typescript not installed' }
    let sf
    try {
      sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
    const constants = new Map()
    const literalNumber = (node) => {
      if (ts.isNumericLiteral(node)) return Number(node.text)
      if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) return -Number(node.operand.text)
      return null
    }
    const collectConstants = (node) => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer !== undefined) {
        const value = literalNumber(node.initializer)
        if (value !== null) constants.set(node.name.text, value)
      }
      ts.forEachChild(node, collectConstants)
    }
    collectConstants(sf)
    const numberValue = (node) => {
      if (node === undefined) return null
      if (ts.isStringLiteral(node)) { const n = Number(node.text.trim()); return Number.isFinite(n) ? n : null }
      if (ts.isNumericLiteral(node)) return Number(node.text)
      if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) return -Number(node.operand.text)
      if (ts.isIdentifier(node)) {
        if (constants.has(node.text)) return constants.get(node.text)
        // `fps` / `durationInFrames` are destructured from useVideoConfig(), so they are
        // not literal constants; the composition metadata supplies them instead.
        if (node.text === 'fps' && typeof fps === 'number') return fps
        if (node.text === 'durationInFrames' && typeof compositionDuration === 'number') return compositionDuration
        return null
      }
      if (ts.isParenthesizedExpression(node)) return numberValue(node.expression)
      // Frame math used by the official track style, e.g. `from={3 * fps}` or `durationInFrames / 2`.
      if (ts.isBinaryExpression(node)) {
        const left = numberValue(node.left)
        const right = numberValue(node.right)
        if (left === null || right === null) return null
        const kind = node.operatorToken.kind
        if (kind === ts.SyntaxKind.AsteriskToken) return left * right
        if (kind === ts.SyntaxKind.SlashToken) return right === 0 ? null : left / right
        if (kind === ts.SyntaxKind.PlusToken) return left + right
        if (kind === ts.SyntaxKind.MinusToken) return left - right
        return null
      }
      return null
    }
    const frameValue = (node) => { const n = numberValue(node); return n === null || !Number.isFinite(n) ? null : Math.round(n) }
    const attrInfo = (opening, name) => {
      const prop = (opening.attributes?.properties ?? []).find((item) => ts.isJsxAttribute(item) && ts.isIdentifier(item.name) && item.name.text === name)
      if (prop === undefined) return { raw: null, value: null, text: null }
      const init = prop.initializer
      if (init === undefined) return { raw: null, value: null, text: null }
      let expr = init
      if (ts.isJsxExpression(init)) expr = init.expression ?? init
      return { raw: expr, value: ts.isExpression(expr) ? frameValue(expr) : null, text: ts.isStringLiteral(expr) ? expr.text : null }
    }
    const openingOf = (node) => (ts.isJsxElement(node) ? node.openingElement : node)
    const transitionDurationOf = (opening) => {
      // `<TransitionSeries.Transition timing={linearTiming({durationInFrames: 15})} />`
      const direct = attrInfo(opening, 'durationInFrames').value
      if (direct !== null) return direct
      const timing = attrInfo(opening, 'timing').raw
      if (timing === null) return 0
      let found = 0
      const walk = (node) => {
        if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === 'durationInFrames') {
          const value = frameValue(node.initializer)
          if (value !== null) found = value
        }
        ts.forEachChild(node, walk)
      }
      walk(timing)
      return found
    }
    const labelOf = (node, opening) => {
      const named = attrInfo(opening, 'name')
      if (named.text !== null && named.text.trim() !== '') return named.text.trim()
      if (ts.isJsxElement(node)) {
        // Text written inside the scene (through markup such as <h1>); nested
        // scenes / tracks keep their own labels.
        let text = ''
        const walk = (child) => {
          if (ts.isJsxText(child)) { text += child.text; return }
          if (ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child)) {
            const childTag = openingOf(child).tagName.getText(sf).split('.').pop()
            if (childTag === 'Sequence' || childTag === 'Track' || childTag === 'Series' || childTag === 'TransitionSeries') return
          }
          ts.forEachChild(child, walk)
        }
        ts.forEachChild(node, walk)
        text = text.replace(/\s+/gu, ' ').trim()
        if (text !== '') return text.slice(0, 36)
      }
      return ''
    }
    const scenes = []
    // `relativeTo` is the frame the scene's own `from` attribute is measured from:
    // 0 for a top-level <Sequence>, the parent's offset for a nested one, the track's
    // offset for Studio-style <Track> children, and the cursor minus the pending
    // transition for TransitionSeries.Sequence. Editors display absolute frames, so
    // they must write `from - relativeTo` back into the attribute.
    const pushScene = (node, opening, offset, durationInFrames, label, relativeTo = 0) => {
      scenes.push({
        index: scenes.length,
        from: offset,
        durationInFrames,
        relativeTo,
        label: label || `场景 ${scenes.length + 1}`,
        start: node.getStart(sf),
        end: node.getEnd(),
      })
    }
    const visit = (node, baseOffset) => {
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
        const opening = openingOf(node)
        const tag = opening.tagName.getText(sf)
        const last = tag.split('.').pop()
        if (last === 'Series' || last === 'TransitionSeries') {
          let cursor = baseOffset
          // A transition overlaps the tail of the previous scene and the head of the next one.
          let pendingTransition = 0
          if (ts.isJsxElement(node)) {
            for (const child of node.children) {
              if (!ts.isJsxElement(child) && !ts.isJsxSelfClosingElement(child)) continue
              const childOpening = openingOf(child)
              const childTag = childOpening.tagName.getText(sf).split('.').pop()
              if (childTag === 'Transition') { pendingTransition = transitionDurationOf(childOpening); continue }
              if (childTag !== 'Sequence') continue
              const duration = attrInfo(childOpening, 'durationInFrames').value ?? 0
              // TransitionSeries.Sequence uses `from` as an offset after the previous scene.
              const offset = attrInfo(childOpening, 'from').value ?? attrInfo(childOpening, 'offset').value ?? 0
              const at = cursor + offset - pendingTransition
              pushScene(child, childOpening, at, duration, labelOf(child, childOpening), cursor - pendingTransition)
              pendingTransition = 0
              cursor = at + duration
            }
          }
          return
        }
        if (last === 'Track') {
          // Studio-style track: every direct child declares its own `from` (relative to the track)
          // and `durationInFrames` inline; nested content is visited with that offset.
          if (ts.isJsxElement(node)) {
            for (const child of node.children) {
              if (!ts.isJsxElement(child) && !ts.isJsxSelfClosingElement(child)) continue
              const childOpening = openingOf(child)
              const from = attrInfo(childOpening, 'from').value ?? 0
              const duration = attrInfo(childOpening, 'durationInFrames').value
              const at = baseOffset + from
              pushScene(child, childOpening, at, duration, labelOf(child, childOpening), baseOffset)
              if (ts.isJsxElement(child)) for (const grandchild of child.children) visit(grandchild, at)
            }
          }
          return
        }
        if (last === 'Sequence') {
          const from = attrInfo(opening, 'from').value ?? 0
          const duration = attrInfo(opening, 'durationInFrames').value
          const at = baseOffset + from
          pushScene(node, opening, at, duration, labelOf(node, opening), baseOffset)
          if (ts.isJsxElement(node)) for (const child of node.children) visit(child, at)
          return
        }
      }
      ts.forEachChild(node, (child) => visit(child, baseOffset))
    }
    visit(sf, 0)
    return { ok: true, scenes }
  }

  /** Outline plus the exact component source it was computed from (for edits). */
  const outlineWithSource = async (sessionId, compositionId = '') => {
    const desk = deskOf(sessionId)
    const meta = await metaOf(desk.projectDir, desk.entryPoint)
    if (meta.ok !== true) return meta
    const comp = meta.compositions.find((item) => item.id === (compositionId || desk.compositionId)) ?? meta.compositions[0]
    if (comp === undefined) return { ok: false, error: 'composition not found' }
    let rootSource = ''
    try { rootSource = await readFile(meta.file, 'utf8') } catch (error) { return { ok: false, error: String(error?.message ?? error) } }
    let componentFile = ''
    if (comp.component !== null) {
      const importRe = /import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/gu
      for (const match of rootSource.matchAll(importRe)) {
        const names = match[1].split(',').map((item) => item.trim().split(/\s+as\s+/u)[0])
        if (!names.includes(comp.component)) continue
        const base = resolve(dirname(meta.file), match[2])
        for (const ext of ['', '.tsx', '.ts', '.jsx', '.js']) {
          if (existsSync(base + ext)) { componentFile = base + ext; break }
        }
        if (componentFile !== '') break
      }
    }
    if (componentFile === '') {
      const walk = async (dir) => {
        let entries = []
        try { entries = await readdir(dir, { withFileTypes: true }) } catch { return '' }
        for (const entry of entries) {
          if (entry.name === 'node_modules' || entry.name === 'out' || entry.name.startsWith('.')) continue
          const full = join(dir, entry.name)
          if (entry.isDirectory()) { const found = await walk(full); if (found !== '') return found; continue }
          if (!/\.(?:tsx|ts|jsx|js)$/iu.test(entry.name)) continue
          try {
            const text = await readFile(full, 'utf8')
            if (new RegExp(`(?:export\\s+)?(?:const|function|class)\\s+${comp.component}\\b`, 'u').test(text)) return full
          } catch { /* skip */ }
        }
        return ''
      }
      componentFile = await walk(dirname(meta.file))
    }
    if (componentFile === '') return { ok: false, error: `找不到组件 ${comp.component ?? ''} 的源文件` }
    let source = ''
    try { source = await readFile(componentFile, 'utf8') } catch (error) { return { ok: false, error: String(error?.message ?? error) } }
    let parser = 'regex'
    let scenes = []
    try {
      const parsed = parseSequenceScenes(source, componentFile, resolve(desk.projectDir), { fps: comp.fps, durationInFrames: comp.durationInFrames })
      if (parsed.ok === true && parsed.scenes.length > 0) { scenes = parsed.scenes; parser = 'typescript-ast' }
    } catch { /* fall back to the conservative regex parser */ }
    if (parser === 'regex') {
      const constants = new Map()
      for (const item of source.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(-?\d+(?:\.\d+)?)/gu)) constants.set(item[1], item[2])
      for (const match of source.matchAll(/<Sequence\b([^>]*)>/gu)) {
        const attrs = {}
        for (const item of match[1].matchAll(/([A-Za-z_][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*([^}]*?)\s*\})/gu)) attrs[item[1]] = item[2] ?? item[3] ?? item[4]
        const num = (value) => { const raw = String(value ?? '').trim(); const n = Number.parseInt(constants.get(raw) ?? raw, 10); return Number.isFinite(n) ? n : null }
        const body = source.slice(match.index + match[0].length).split('</Sequence>')[0] ?? ''
        const text = body.replace(/<[^>]*>/gu, ' ').replace(/\{[^}]*\}/gu, ' ').replace(/\s+/gu, ' ').trim()
        scenes.push({ index: scenes.length, from: num(attrs.from), durationInFrames: num(attrs.durationInFrames), label: String(attrs.name ?? '').trim() || text.slice(0, 36) || `场景 ${scenes.length + 1}` })
      }
    }
    return { ok: true, file: componentFile, composition: comp, parser, scenes, totalFrames: comp.durationInFrames ?? 0, source }
  }

  /** Public outline: the same parse without the raw component source. */
  const outlineOf = async (sessionId, compositionId = '') => {
    const { source, ...outline } = await outlineWithSource(sessionId, compositionId)
    return outline
  }

  /**
   * Lease for panel edits that write source files. Renders and other sessions
   * block them; the same session's preview build only reads sources, so the
   * edit may proceed beside it (the next poll rebuilds anyway).
   */
  const acquireEdit = (root, sessionId, action) => {
    const lease = acquireProject(root, sessionId, 'revert')
    if (lease.ok) return lease
    if (lease.holder === sessionId && lease.busyKind === 'preview') return { ok: true, token: null }
    throw new Error(lease.holder === sessionId ? `预览或渲染正在运行，请稍后再${action}` : '项目正在被另一个对话使用，请稍后再试')
  }

  const updateComposition = async (sessionId, input) => {
    const desk = deskOf(sessionId)
    if (desk.busy !== null) throw new Error(`another operation is running (${desk.busy})`)
    const { root } = await checkProject(desk.projectDir)
    const lease = acquireEdit(root, sessionId, '修改')
    try {
      const meta = await metaOf(desk.projectDir, desk.entryPoint)
      if (meta.ok !== true) throw new Error(meta.error)
      const comp = meta.compositions.find((item) => item.id === (input.compositionId || desk.compositionId))
      if (comp === undefined) throw new Error('composition not found')
      const original = await readFile(meta.file, 'utf8')
      let source = original
      let changed = false
      const blocks = [...source.matchAll(/<Composition\b([\s\S]*?)\/>/gu)]
      for (const block of blocks) {
        const attrs = {}
        for (const item of block[1].matchAll(/([A-Za-z_][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*([^}]*?)\s*\})/gu)) attrs[item[1]] = item[2] ?? item[3] ?? item[4]
        if (attrs.id !== comp.id) continue
        let next = block[0]
        for (const key of ['width', 'height', 'fps', 'durationInFrames']) {
          const value = Number(input[key])
          if (!Number.isFinite(value) || value <= 0) continue
          const re = new RegExp(`\\b${key}\\s*=\\s*(?:"[^"]*"|'[^']*'|\\{[^}]*\\})`, 'u')
          if (re.test(next)) next = next.replace(re, `${key}={${Math.round(value)}}`)
          else next = next.replace(/\s*\/>$/u, ` ${key}={${Math.round(value)}} />`)
        }
        source = source.slice(0, block.index) + next + source.slice(block.index + block[0].length)
        changed = true
        break
      }
      if (!changed) throw new Error('composition block not found')
      const before = await readProjectSnapshot(root, desk.entryPoint)
      // Never clobber an edit the agent saved while this one was being prepared.
      if (await readFile(meta.file, 'utf8') !== original) throw new Error('文件在编辑期间被修改，请重试')
      await writeFile(meta.file, source, 'utf8')
      const after = await readProjectSnapshot(root, desk.entryPoint)
      recordChange(desk, diffSnapshots(before, after), before, after, '属性面板更新 Composition')
      desk.snapshot = after
      log(desk, `◆ 已更新 ${comp.id}：${['width', 'height', 'fps', 'durationInFrames'].filter((key) => Number.isFinite(Number(input[key]))).map((key) => `${key}=${input[key]}`).join(' ')}`)
      touch(desk)
      return { composition: comp.id }
    } finally {
      releaseProject(root, lease.token)
    }
  }

  const updateSequence = async (sessionId, input) => {
    const desk = deskOf(sessionId)
    if (desk.busy !== null) throw new Error(`another operation is running (${desk.busy})`)
    const { root } = await checkProject(desk.projectDir)
    const lease = acquireEdit(root, sessionId, '调整')
    try {
      // The outline is computed from the very text we edit, so its scene
      // offsets can never refer to a stale read of the file.
      const outline = await outlineWithSource(sessionId, input.compositionId ?? '')
      if (outline.ok !== true) throw new Error(outline.error || '场景解析失败')
      const index = Number(input.index)
      if (!Number.isInteger(index) || index < 0) throw new Error('场景序号不合法')
      const source = outline.source
      const sceneMeta = Array.isArray(outline.scenes) ? outline.scenes[index] : undefined
      let nextSource = ''
      if (sceneMeta !== undefined && Number.isInteger(sceneMeta.start) && Number.isInteger(sceneMeta.end)) {
        const slice = source.slice(sceneMeta.start, sceneMeta.end)
        // Scene tags are not always <Sequence>: <Track> children keep their own
        // component name and TransitionSeries nests `TransitionSeries.Sequence`.
        const tagMatch = slice.match(/^<[A-Za-z][\w.]*\b[^>]*>/u)
        if (tagMatch === null) throw new Error('场景标签解析失败')
        const next = rewriteSceneTag(tagMatch[0], input.from, input.durationInFrames, sceneMeta.relativeTo)
        nextSource = source.slice(0, sceneMeta.start) + next + slice.slice(tagMatch[0].length)
      } else {
        const blocks = [...source.matchAll(/<Sequence\b([^>]*)>/gu)]
        if (blocks[index] === undefined) throw new Error('场景不存在')
        const block = blocks[index]
        const next = rewriteSceneTag(block[0], input.from, input.durationInFrames, 0)
        nextSource = source.slice(0, block.index) + next + source.slice(block.index + block[0].length)
      }
      const before = await readProjectSnapshot(root, desk.entryPoint)
      // Never clobber an edit the agent saved while this one was being prepared.
      if (await readFile(outline.file, 'utf8') !== source) throw new Error('文件在编辑期间被修改，请重试')
      await writeFile(outline.file, nextSource, 'utf8')
      const after = await readProjectSnapshot(root, desk.entryPoint)
      recordChange(desk, diffSnapshots(before, after), before, after, '时间轴调整场景')
      desk.snapshot = after
      log(desk, `◆ 时间轴调整场景 ${index + 1}`)
      touch(desk)
      return { index, from: Number(input.from), durationInFrames: Number(input.durationInFrames) }
    } finally {
      releaseProject(root, lease.token)
    }
  }

  const changeOf = (sessionId, changeId) => {
    const desk = deskOf(sessionId)
    const change = desk.changes.find((item) => item.id === changeId)
    if (change === undefined) throw new Error('change not found')
    return { id: change.id, time: change.time, note: change.note, files: change.files, preview: change.files.map((file) => file.preview).filter(Boolean).join('\n') }
  }

  return { deskOf, log, renderStill, renderVideo, stateOf, fileOf, metaOf, ensurePreview, previewPage, touch, approveExport, revertChange, assignProject, normalizeEntryPoint, lockOf, listPromptDocs, importPromptDoc, deletePromptDoc, ensureDataLayout, listTemplates, createProject, startInstall, cancelInstall, historyOf, outputPathOf, listAssets, uploadAsset, deleteAsset, outlineOf, updateComposition, updateSequence, changeOf }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
}

/** MIME types that execute when opened as a document (scripts in HTML/SVG). */
const ACTIVE_DOCUMENT_TYPES = new Set(['text/html; charset=utf-8', 'image/svg+xml'])

/** Serve a static asset for the preview iframe. */
async function serveAsset(res, filePath, headOnly = false, navigation = false) {
  const info = await stat(filePath)
  if (!info.isFile()) throw new Error('not a file')
  const ext = filePath.slice(filePath.lastIndexOf('.')).toLowerCase()
  const type = MIME[ext] ?? 'application/octet-stream'
  res.statusCode = 200
  res.setHeader('content-type', type)
  res.setHeader('content-length', String(info.size))
  res.setHeader('cache-control', 'no-store')
  // The preview iframe is sandboxed into an opaque origin; these static
  // assets are deliberately readable as cross-origin resources.
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('cross-origin-resource-policy', 'cross-origin')
  res.setHeader('x-content-type-options', 'nosniff')
  // Inside the sandboxed preview an HTML/SVG asset is harmless, but opened as a
  // top-level document it would run script in the DSH origin with the session
  // cookie. Chromium tags top-level navigations with `Sec-Fetch-Dest: document`;
  // only those get an opaque-origin sandbox, subresource loads are untouched.
  if (navigation && ACTIVE_DOCUMENT_TYPES.has(type)) res.setHeader('content-security-policy', "sandbox; default-src 'none'")
  if (headOnly) { res.end(); return }
  createReadStream(filePath).pipe(res)
}

/** Serve a PNG/MP4 with Range support so <video> can seek. */
async function serveFile(req, res, filePath) {
  const info = await stat(filePath)
  const type = filePath.endsWith('.mp4') ? 'video/mp4' : 'image/png'
  const range = req.headers.range
  if (range === undefined) {
    res.statusCode = 200
    res.setHeader('content-type', type)
    res.setHeader('x-content-type-options', 'nosniff')
    res.setHeader('content-length', String(info.size))
    res.setHeader('accept-ranges', 'bytes')
    res.setHeader('cache-control', 'no-store')
    if (req.method === 'HEAD') { res.end(); return }
    createReadStream(filePath).pipe(res)
    return
  }
  const match = /^bytes=(\d*)-(\d*)$/u.exec(range)
  if (match === null || (match[1] === '' && match[2] === '')) {
    res.statusCode = 416
    res.setHeader('content-range', `bytes */${info.size}`)
    res.end()
    return
  }
  let start
  let end
  if (match[1] === '') {
    const suffix = Number(match[2])
    if (!Number.isFinite(suffix) || suffix <= 0) {
      res.statusCode = 416
      res.setHeader('content-range', `bytes */${info.size}`)
      res.end()
      return
    }
    start = Math.max(0, info.size - suffix)
    end = info.size - 1
  } else {
    start = Number(match[1])
    end = match[2] === '' ? info.size - 1 : Math.min(info.size - 1, Number(match[2]))
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= info.size || start > end) {
    res.statusCode = 416
    res.setHeader('content-range', `bytes */${info.size}`)
    res.end()
    return
  }
  res.statusCode = 206
  res.setHeader('content-type', type)
  res.setHeader('x-content-type-options', 'nosniff')
  res.setHeader('content-range', `bytes ${start}-${end}/${info.size}`)
  res.setHeader('accept-ranges', 'bytes')
  res.setHeader('content-length', String(end - start + 1))
  if (req.method === 'HEAD') { res.end(); return }
  createReadStream(filePath, { start, end }).pipe(res)
}

/** Tool registration. */
function registerTools(ctx, studio) {
  const sessionIdOf = (exec) => exec.agent.session.id

  ctx.tools.register(defineTool({
    name: 'remotion_render_frame',
    description: 'Render one still frame of a Remotion composition into out/studio/*.png and show it in the MilkyFrog-Remotion workbench tab. Use this after every code change as the cheap visual check (a still costs seconds; a full video costs minutes). projectDir must be the absolute folder containing package.json with the remotion dependency; compositionId is the id registered in src/Root.tsx.',
    parameters: {
      projectDir: { type: 'string', required: true, description: 'Absolute path of the Remotion project folder.' },
      compositionId: { type: 'string', required: true, description: 'Composition id registered in Root.tsx, e.g. "HelloWorld".' },
      frame: { type: 'number', description: 'Frame number to render (default: current workbench frame).' },
      entryPoint: { type: 'string', description: 'Entry file relative to projectDir (default: src/index.ts).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          outputPath: { type: 'string', required: true, description: 'Absolute path of the rendered PNG.' },
          durationMs: { type: 'number', required: true, description: 'Wall-clock render time in milliseconds.' },
        },
      },
      render: textRender((v) => `Rendered still → ${v.outputPath} (${Math.round(v.durationMs / 1000)}s). It is now visible in the MilkyFrog-Remotion tab.`),
    },
    execute: async (args, exec) => {
      exec.signal.throwIfAborted()
      const result = await studio.renderStill(sessionIdOf(exec), args)
      return result
    },
  }))

  ctx.tools.register(defineTool({
    name: 'remotion_render_video',
    description: 'Render a full Remotion composition to out/studio/*.mp4. The workbench must have confirmed export for this session first; otherwise the tool fails with 导出未获确认. Use remotion_render_frame while iterating, and only call this after the user approves in the MilkyFrog-Remotion → 审查 → 导出确认 area.',
    parameters: {
      projectDir: { type: 'string', required: true, description: 'Absolute path of the Remotion project folder.' },
      compositionId: { type: 'string', required: true, description: 'Composition id registered in Root.tsx.' },
      entryPoint: { type: 'string', description: 'Entry file relative to projectDir (default: src/index.ts).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          outputPath: { type: 'string', required: true, description: 'Absolute path of the rendered MP4.' },
          durationMs: { type: 'number', required: true, description: 'Wall-clock render time in milliseconds.' },
        },
      },
      render: textRender((v) => `Rendered video → ${v.outputPath} (${Math.round(v.durationMs / 1000)}s). Playable in the MilkyFrog-Remotion tab.`),
    },
    execute: async (args, exec) => {
      exec.signal.throwIfAborted()
      return studio.renderVideo(sessionIdOf(exec), args)
    },
  }))
}

export function apply(ctx) {
  const studio = createStudio(ctx)
  void studio.ensureDataLayout().catch(() => {})
  const connection = ctx.connection
  const rejected = (req, res) => {
    const status = connection.requestRejection(req)
    if (status === undefined) return false
    res.statusCode = status
    res.end()
    return true
  }

  registerTools(ctx, studio)

  // Publish the bundled skills through the agent's skill registry. The catalog
  // is built from `list()`; `get()` re-reads the file so an edit shows up on the
  // next session without reloading the plugin. Relative links inside a skill
  // resolve against its own directory (resourceBase).
  ctx.skills.registerProvider((control) => ({
    name: SKILL_PROVIDER,
    async list(options) {
      const found = await listBundledSkills(ctx.logger, options.signal)
      return {
        candidates: found.map((skill) => ({
          name: skill.name,
          description: skill.description,
          ...(skill.whenToUse === undefined ? {} : { whenToUse: skill.whenToUse }),
          invocation: { modelInvocable: true, userInvocable: true },
          provider: SKILL_PROVIDER,
          source: 'bundled',
          rank: BUNDLED_SKILL_RANK,
          resourceBase: { kind: 'directory', path: skill.directory.split(sep).join('/') },
          locator: skill.file,
        })),
        complete: true,
      }
    },
    async get(candidate, options) {
      const { rank: _rank, locator: _locator, ...summary } = candidate
      const file = candidate.locator
      let raw
      try {
        raw = await readFile(file, { encoding: 'utf8', signal: options.signal })
      } catch (error) {
        if (options.signal?.aborted === true) throw error
        const code = error?.code
        // A file that vanished invalidates the catalog; a transient read error is retried by the registry.
        if (code === 'ENOENT' || code === 'ENOTDIR') { control.invalidate(); return undefined }
        throw error
      }
      return { ...summary, content: parseSkillDocument(raw, file).content }
    },
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/state`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const sessionId = url.searchParams.get('sessionId') ?? ''
      const desk = studio.deskOf(sessionId)
      const projectDir = url.searchParams.get('projectDir')
      if (projectDir !== null && projectDir.trim() !== '') studio.assignProject(desk, projectDir.trim())
      const compositionId = url.searchParams.get('compositionId')
      if (compositionId !== null && compositionId.trim() !== '') desk.compositionId = compositionId.trim()
      const entryPoint = url.searchParams.get('entryPoint')
      if (entryPoint !== null && entryPoint.trim() !== '') {
        try { desk.entryPoint = studio.normalizeEntryPoint(desk.projectDir, entryPoint) } catch { /* keep the current entry point */ }
      }
      if (desk.projectDir !== '') {
        void studio.ensurePreview(sessionId).catch((error) => {
          desk.preview.status = 'error'
          desk.preview.error = String(error?.message ?? error)
          studio.touch(desk)
        })
      }
      sendJson(res, 200, { ok: true, state: studio.stateOf(sessionId) })
    },
  }), 'milkyfrog-remotion: state')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/meta`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const projectDir = url.searchParams.get('projectDir') ?? ''
      const entryPoint = url.searchParams.get('entryPoint') ?? 'src/index.ts'
      sendJson(res, 200, { ok: true, meta: await studio.metaOf(projectDir, entryPoint) })
    },
  }), 'milkyfrog-remotion: meta')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/preview/build`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
      const body = await readBody(req)
      if (body === undefined) { sendJson(res, 413, { ok: false, error: 'body too large' }); return }
      let input
      try { input = JSON.parse(body) } catch { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
      const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
      const desk = studio.deskOf(sessionId)
      if (typeof input.projectDir === 'string' && input.projectDir.trim() !== '') studio.assignProject(desk, input.projectDir.trim())
      if (typeof input.entryPoint === 'string' && input.entryPoint.trim() !== '') {
        try { desk.entryPoint = studio.normalizeEntryPoint(desk.projectDir, input.entryPoint) } catch { /* keep the current entry point */ }
      }
      sendJson(res, 202, { ok: true })
      studio.ensurePreview(sessionId, true).catch(() => {})
    },
  }), 'milkyfrog-remotion: preview build')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/preview/page`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; res.end(); return }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const sessionId = url.searchParams.get('sessionId') ?? ''
      const desk = studio.deskOf(sessionId)
      if (desk.preview.status !== 'ready') {
        res.statusCode = 409
        res.setHeader('content-type', 'text/plain; charset=utf-8')
        res.end('preview is not ready')
        return
      }
      const compositionId = url.searchParams.get('compositionId') || desk.compositionId
      let bundleSource = ''
      if (req.method !== 'HEAD') {
        try {
          bundleSource = await readFile(join(desk.preview.dir, 'bundle.js'), 'utf8')
        } catch {
          res.statusCode = 500
          res.setHeader('content-type', 'text/plain; charset=utf-8')
          res.end('preview bundle is unavailable')
          return
        }
      }
      res.statusCode = 200
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.setHeader('cache-control', 'no-store')
      res.setHeader('access-control-allow-origin', '*')
      res.setHeader('cross-origin-resource-policy', 'cross-origin')
      res.setHeader('x-content-type-options', 'nosniff')
      if (req.method === 'HEAD') { res.end(); return }
      res.end(studio.previewPage(sessionId, compositionId, desk.preview.version, bundleSource, desk.preview.token))
    },
  }), 'milkyfrog-remotion: preview page')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/preview/bundle.js`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; res.end(); return }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const sessionId = url.searchParams.get('sessionId') ?? ''
      const desk = studio.deskOf(sessionId)
      if (desk.preview.dir === '') { res.statusCode = 404; res.end(); return }
      try {
        await serveAsset(res, join(desk.preview.dir, 'bundle.js'), req.method === 'HEAD')
      } catch {
        res.statusCode = 404
        res.end()
      }
    },
  }), 'milkyfrog-remotion: preview bundle')

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: `${API}/preview/public`,
    handler: async (req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; res.end(); return }
      const requestUrl = new URL(req.url ?? '/', 'http://127.0.0.1')
      const pathname = requestUrl.pathname
      let rest
      try {
        const prefix = `${API}/preview/public/`
        const tail = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : pathname.replace(/^\/+/u, '')
        rest = decodeURIComponent(tail)
      } catch {
        sendJson(res, 400, { ok: false, error: 'invalid URL encoding' })
        return
      }
      const slash = rest.indexOf('/')
      const tokenSlash = slash > 0 ? rest.indexOf('/', slash + 1) : -1
      if (slash <= 0 || tokenSlash <= slash + 1) { res.statusCode = 404; res.end(); return }
      const sessionId = rest.slice(0, slash)
      const token = rest.slice(slash + 1, tokenSlash)
      const relative = rest.slice(tokenSlash + 1)
      const desk = studio.deskOf(sessionId)
      // The preview iframe is sandboxed without allow-same-origin, so static
      // assets cannot carry the DSH cookie. A per-build random token embedded
      // in the preview HTML grants read-only access to this project's public/.
      if (!(token !== '' && token === desk.preview.token)) {
        if (rejected(req, res)) return
      }
      if (desk.projectDir === '') { res.statusCode = 404; res.end(); return }
      const publicDir = resolve(join(desk.projectDir, 'public'))
      const filePath = resolve(join(publicDir, relative))
      if (filePath !== publicDir && !filePath.startsWith(publicDir + sep)) { res.statusCode = 403; res.end(); return }
      try {
        await serveAsset(res, filePath, req.method === 'HEAD', req.headers['sec-fetch-dest'] === 'document')
      } catch {
        res.statusCode = 404
        res.end()
      }
    },
  }), 'milkyfrog-remotion: preview public')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/render`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
      const body = await readBody(req)
      if (body === undefined) { sendJson(res, 413, { ok: false, error: 'body too large' }); return }
      let input
      try { input = JSON.parse(body) } catch { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
      const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
      const desk = studio.deskOf(sessionId)
      if (typeof input.projectDir === 'string' && input.projectDir.trim() !== '') studio.assignProject(desk, input.projectDir.trim())
      if (typeof input.compositionId === 'string' && input.compositionId.trim() !== '') desk.compositionId = input.compositionId.trim()
      if (Number.isFinite(Number(input.frameIndex))) desk.frameIndex = Math.max(0, Math.trunc(Number(input.frameIndex)))
      if (desk.busy !== null) { sendJson(res, 409, { ok: false, error: `busy: ${desk.busy}` }); return }
      const kind = input.kind === 'video' ? 'video' : 'frame'
      if (kind === 'video' && desk.approvedForExport !== true) { sendJson(res, 409, { ok: false, error: '导出未获确认：请先确认导出' }); return }
      if (desk.projectDir !== '') {
        const held = studio.lockOf(desk, sessionId)
        if (held !== null && !(held.sessionId === sessionId && held.kind === kind)) {
          sendJson(res, 409, {
            ok: false,
            error: held.sessionId !== sessionId
              ? '项目正在被另一个对话使用，请稍后再试'
              : held.kind === 'preview' ? '实时预览正在编译，请稍候再渲染' : '已有渲染任务正在进行',
          })
          return
        }
      }
      sendJson(res, 202, { ok: true, started: kind })
      // Fire and forget; the panel polls /state for progress.
      const run = kind === 'video' ? studio.renderVideo(sessionId, {}) : studio.renderStill(sessionId, {})
      run.catch(() => {})
    },
  }), 'milkyfrog-remotion: render')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/approve`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
      const body = await readBody(req)
      if (body === undefined) { sendJson(res, 413, { ok: false, error: 'body too large' }); return }
      let input
      try { input = JSON.parse(body) } catch { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
      const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
      try {
        sendJson(res, 200, { ok: true, ...studio.approveExport(sessionId) })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: approve export')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/revert`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
      const body = await readBody(req)
      if (body === undefined) { sendJson(res, 413, { ok: false, error: 'body too large' }); return }
      let input
      try { input = JSON.parse(body) } catch { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
      const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
      const changeId = typeof input.changeId === 'string' ? input.changeId : ''
      try {
        const result = await studio.revertChange(sessionId, changeId)
        sendJson(res, 200, { ok: true, ...result })
        studio.ensurePreview(sessionId, true).catch(() => {})
      } catch (error) {
        sendJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: revert')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/followup`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
      const body = await readBody(req)
      if (body === undefined) { sendJson(res, 413, { ok: false, error: 'body too large' }); return }
      let input
      try { input = JSON.parse(body) } catch { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
      const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
      const text = typeof input.text === 'string' ? input.text.trim() : ''
      if (text === '') { sendJson(res, 400, { ok: false, error: 'empty instruction' }); return }
      if (text.length > MAX_FOLLOWUP_CHARS) { sendJson(res, 400, { ok: false, error: `instruction too long (max ${MAX_FOLLOWUP_CHARS})` }); return }
      const agent = ctx.agents.get(sessionId)
      if (agent === undefined) { sendJson(res, 404, { ok: false, error: 'session agent is not live' }); return }
      const desk = studio.deskOf(sessionId)
      try {
        await agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
      } catch (error) {
        sendJson(res, 502, { ok: false, error: String(error?.message ?? error) })
        return
      }
      desk.approvedForExport = false
      desk.agentRequestAt = Date.now()
      desk.agentRequestText = text.slice(0, 160)
      if (desk.phase !== 'empty') desk.phase = 'iterating'
      studio.log(desk, `◆ 微调 → agent: ${text}`)
      sendJson(res, 200, { ok: true })
    },
  }), 'milkyfrog-remotion: followup')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/prompts`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
      try {
        const docs = await studio.listPromptDocs()
        sendJson(res, 200, { ok: true, docs })
      } catch (error) {
        sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: prompts')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/prompts/import`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
      try {
        const body = await readBody(req, 2 * 1024 * 1024)
        if (body === undefined) { sendJson(res, 413, { ok: false, error: 'body too large' }); return }
        let input
        try { input = JSON.parse(body) } catch { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
        const doc = await studio.importPromptDoc(input)
        sendJson(res, 200, { ok: true, doc })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: prompts import')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/prompts/delete`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
      try {
        const body = await readBody(req)
        if (body === undefined) { sendJson(res, 413, { ok: false, error: 'body too large' }); return }
        let input
        try { input = JSON.parse(body) } catch { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
        const result = await studio.deletePromptDoc(input?.id)
        sendJson(res, 200, { ok: true, ...result })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: prompts delete')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/browse`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      let target = (url.searchParams.get('path') ?? '').trim()
      if (target === '') target = homedir()
      if (!isAbsolute(target)) { sendJson(res, 400, { ok: false, error: 'path must be absolute' }); return }
      try {
        const entries = await readdir(target, { withFileTypes: true })
        const dirs = entries
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name)
          .sort((a, b) => a.localeCompare(b, 'zh-CN'))
          .slice(0, 400)
        sendJson(res, 200, { ok: true, path: target, parent: dirname(target), dirs })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: browse')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/templates`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
      sendJson(res, 200, { ok: true, templates: studio.listTemplates() })
    },
  }), 'milkyfrog-remotion: templates')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/project/create`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
      const body = await readBody(req, 4 * 1024 * 1024)
      if (body === undefined) { sendJson(res, 413, { ok: false, error: 'body too large' }); return }
      let input
      try { input = JSON.parse(body) } catch { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
      const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
      const desk = studio.deskOf(sessionId)
      try {
        const result = await studio.createProject(sessionId, input)
        studio.assignProject(desk, result.projectDir)
        desk.entryPoint = 'src/index.ts'
        desk.compositionId = result.templateId
        studio.touch(desk)
        sendJson(res, 200, { ok: true, ...result })
        // A fresh project has no node_modules yet: install them in the
        // background (the job starts the first preview build itself) unless
        // the caller opted out.
        if (result.needsInstall && input.autoInstall !== false) {
          studio.startInstall(sessionId, { warmBrowser: input.warmBrowser !== false }).catch((error) => {
            desk.error = String(error?.message ?? error)
            studio.touch(desk)
          })
        } else {
          void studio.ensurePreview(sessionId, true).catch(() => {})
        }
      } catch (error) {
        sendJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: project create')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/project/install`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
      const body = await readBody(req)
      if (body === undefined) { sendJson(res, 413, { ok: false, error: 'body too large' }); return }
      let input
      try { input = JSON.parse(body) } catch { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
      const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
      if (input.cancel === true) {
        sendJson(res, 200, { ok: true, cancelled: studio.cancelInstall(sessionId) })
        return
      }
      try {
        const job = await studio.startInstall(sessionId, { projectDir: input.projectDir, warmBrowser: input.warmBrowser !== false })
        sendJson(res, 202, { ok: true, install: { status: job.status, phase: job.phase, startedAt: job.startedAt } })
      } catch (error) {
        sendJson(res, 409, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: project install')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/history`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const sessionId = url.searchParams.get('sessionId') ?? ''
      try {
        sendJson(res, 200, { ok: true, entries: await studio.historyOf(sessionId) })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: history')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/output`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; res.end(); return }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const sessionId = url.searchParams.get('sessionId') ?? ''
      const desk = studio.deskOf(sessionId)
      try {
        await serveFile(req, res, studio.outputPathOf(desk, url.searchParams.get('name') ?? ''))
      } catch {
        res.statusCode = 404
        res.end()
      }
    },
  }), 'milkyfrog-remotion: output')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/assets`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const sessionId = url.searchParams.get('sessionId') ?? ''
      try {
        sendJson(res, 200, { ok: true, assets: await studio.listAssets(sessionId) })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: assets')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/assets/upload`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
      const body = await readBody(req, Math.ceil(MAX_ASSET_BYTES * 1.4) + 1024 * 1024)
      if (body === undefined) { sendJson(res, 413, { ok: false, error: '文件过大' }); return }
      let input
      try { input = JSON.parse(body) } catch { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
      const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
      try {
        const result = await studio.uploadAsset(sessionId, input)
        sendJson(res, 200, { ok: true, ...result, assets: await studio.listAssets(sessionId) })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: assets upload')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/assets/delete`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
      const body = await readBody(req)
      if (body === undefined) { sendJson(res, 413, { ok: false, error: 'body too large' }); return }
      let input
      try { input = JSON.parse(body) } catch { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
      const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
      try {
        await studio.deleteAsset(sessionId, input.path)
        sendJson(res, 200, { ok: true, assets: await studio.listAssets(sessionId) })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: assets delete')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/asset`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; res.end(); return }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const sessionId = url.searchParams.get('sessionId') ?? ''
      const desk = studio.deskOf(sessionId)
      if (desk.projectDir === '') { res.statusCode = 404; res.end(); return }
      const publicDir = resolve(join(desk.projectDir, 'public'))
      const filePath = resolve(join(publicDir, url.searchParams.get('path') ?? ''))
      if (filePath !== publicDir && !filePath.startsWith(publicDir + sep)) { res.statusCode = 403; res.end(); return }
      try {
        await serveAsset(res, filePath, req.method === 'HEAD', req.headers['sec-fetch-dest'] === 'document')
      } catch {
        res.statusCode = 404
        res.end()
      }
    },
  }), 'milkyfrog-remotion: asset')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/outline`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const sessionId = url.searchParams.get('sessionId') ?? ''
      const projectDir = url.searchParams.get('projectDir') ?? ''
      if (projectDir.trim() !== '') studio.assignProject(studio.deskOf(sessionId), projectDir)
      const entryPoint = url.searchParams.get('entryPoint') ?? ''
      if (entryPoint.trim() !== '') {
        const desk = studio.deskOf(sessionId)
        try { desk.entryPoint = studio.normalizeEntryPoint(desk.projectDir, entryPoint) } catch { /* keep the current entry point */ }
      }
      try {
        sendJson(res, 200, { ok: true, outline: await studio.outlineOf(sessionId, url.searchParams.get('compositionId') ?? '') })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: outline')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/composition/update`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
      const body = await readBody(req)
      if (body === undefined) { sendJson(res, 413, { ok: false, error: 'body too large' }); return }
      let input
      try { input = JSON.parse(body) } catch { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
      const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
      if (typeof input.projectDir === 'string' && input.projectDir.trim() !== '') studio.assignProject(studio.deskOf(sessionId), input.projectDir)
      try {
        const result = await studio.updateComposition(sessionId, input)
        sendJson(res, 200, { ok: true, ...result })
        void studio.ensurePreview(sessionId, true).catch(() => {})
      } catch (error) {
        sendJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: composition update')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/sequence/update`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
      const body = await readBody(req)
      if (body === undefined) { sendJson(res, 413, { ok: false, error: 'body too large' }); return }
      let input
      try { input = JSON.parse(body) } catch { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
      const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
      if (typeof input.projectDir === 'string' && input.projectDir.trim() !== '') studio.assignProject(studio.deskOf(sessionId), input.projectDir)
      try {
        const result = await studio.updateSequence(sessionId, input)
        sendJson(res, 200, { ok: true, ...result })
        void studio.ensurePreview(sessionId, true).catch(() => {})
      } catch (error) {
        sendJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: sequence update')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/change`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      try {
        sendJson(res, 200, { ok: true, change: studio.changeOf(url.searchParams.get('sessionId') ?? '', url.searchParams.get('changeId') ?? '') })
      } catch (error) {
        sendJson(res, 404, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }), 'milkyfrog-remotion: change')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/file`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; res.end(); return }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const sessionId = url.searchParams.get('sessionId') ?? ''
      const kind = url.searchParams.get('kind') === 'video' ? 'video' : 'frame'
      const filePath = studio.fileOf(sessionId, kind)
      if (filePath === undefined) { res.statusCode = 404; res.end(); return }
      try {
        await serveFile(req, res, filePath)
      } catch {
        res.statusCode = 404
        res.end()
      }
    },
  }), 'milkyfrog-remotion: file')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/capabilities`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
      sendJson(res, 200, {
        ok: true,
        product: 'MilkyFrog-Remotion',
        version: PLUGIN_VERSION,
        apiVersion: API_VERSION,
        schemaVersion: DATA_SCHEMA_VERSION,
        features: ['preview', 'render', 'templates', 'assets', 'history', 'outline', 'timeline', 'prompts', 'project-manifest'],
      })
    },
  }), 'milkyfrog-remotion: capabilities')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${API}/diag`,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
      sendJson(res, 200, {
        ok: true,
        // Keep diagnostics useful without leaking host paths, environment
        // variables or process identifiers to any authenticated page.
        electron: process.versions.electron ?? null,
        node: process.versions.node,
      })
    },
  }), 'milkyfrog-remotion: diag')

  ctx.logger?.info?.('milkyfrog-remotion host ready')
}
