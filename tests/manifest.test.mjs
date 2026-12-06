import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => readFileSync(join(root, relative), 'utf8');
const requireFile = (relative) => {
  const full = join(root, relative);
  assert.ok(existsSync(full), `missing file: ${relative}`);
  assert.ok(statSync(full).size > 0, `empty file: ${relative}`);
  return full;
};
const frontmatter = (relative) => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(read(relative));
  assert.ok(match, `${relative} has no YAML frontmatter`);
  const field = (key) => {
    const line = match[1].split(/\r?\n/u).find((item) => item.startsWith(`${key}:`));
    return line === undefined ? undefined : line.slice(key.length + 1).trim();
  };
  return { name: field('name'), description: field('description') };
};

const pkg = JSON.parse(read('package.json'));
assert.equal(pkg.name, 'milkyfrog-remotion');
assert.equal(pkg.productName, 'MilkyFrog-Remotion');
assert.equal(pkg.version, '0.1.1');
assert.notEqual(pkg.private, true, 'package must be publishable');
assert.equal(pkg.license, 'MIT');
assert.ok(pkg.description && pkg.description.length > 20, 'description is too short');
assert.ok(Array.isArray(pkg.files) && pkg.files.includes('docs'), 'files must include docs');
assert.ok(pkg.files.includes('skills'), 'files must include skills');
assert.ok(pkg.files.includes('templates') && pkg.files.includes('templates.mjs'), 'files must include the project templates');
assert.ok(pkg.scripts && pkg.scripts.test === 'node tests/manifest.test.mjs && node tests/sequence-parser.test.mjs && node tests/audio.test.mjs');
assert.ok(pkg.scripts['test:parser'] === 'node tests/sequence-parser.test.mjs');
assert.ok(pkg.scripts['test:audio'] === 'node tests/audio.test.mjs');
assert.ok(pkg.devDependencies && typeof pkg.devDependencies.typescript === 'string', 'typescript devDependency is required by the parser test');
assert.ok(pkg.engines && pkg.engines.dsh, 'engines.dsh is required');

const required = [
  'index.js',
  'client.js',
  'cordis.patch.yml',
  'icon.svg',
  'README.md',
  'README.en.md',
  'LICENSE',
  'docs/preview.svg',
  'docs/DETAIL.zh.md',
  'docs/DETAIL.en.md',
  'docs/ARCHITECTURE.md',
  'docs/EXTENSIBILITY.md',
  'skills/dsh-remotion-workbench.md',
  'skills/procedural-audio.md',
  'templates.mjs',
  'templates/make-audio.mjs',
  'templates/beats.ts',
  'templates/score.json',
  'templates/scene-default.tsx',
  'templates/scene-beat.tsx',
  'templates/scene-three.tsx',
  'skills/remotion-best-practices/SKILL.md',
  'skills/remotion-best-practices/NOTICE.md',
  'tests/sequence-parser.test.mjs',
  'tests/audio.test.mjs'
];
for (const file of required) requireFile(file);

for (const locale of ['zh', 'en']) {
  const file = JSON.parse(read(`locale/${locale}.json`));
  const meta = file.meta || file;
  assert.ok(meta.title, `${locale}.title missing`);
  assert.ok(meta.description, `${locale}.description missing`);
  assert.ok(meta.detail && /^docs\/DETAIL\.(zh|en)\.md$/.test(meta.detail), `${locale}.detail must point to localized detail doc`);
  requireFile(meta.detail);
  const lines = read(meta.detail).split(/\r?\n/).filter((line) => line.trim() !== '');
  assert.ok(lines.length > 0 && lines.length <= 20, `${locale} detail must have 1-20 non-empty lines`);
  assert.ok(lines[0].trim().startsWith('!['), `${locale} detail must start with an image`);
}

const svg = read('docs/preview.svg');
assert.ok(svg.trimStart().startsWith('<svg'), 'preview.svg must be an SVG');
const viewBox = /\bviewBox="0 0 (\d+) (\d+)"/.exec(svg);
assert.ok(viewBox && Number(viewBox[1]) > 0 && Number(viewBox[2]) > 0, 'preview.svg has no valid viewBox');
assert.ok(read('icon.svg').includes('<svg'), 'icon.svg must be an SVG');

// Every bundled skill: a lowercase hyphenated name and a non-empty description.
const skillName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const skillsDir = join(root, 'skills');
for (const entry of readdirSync(skillsDir, { withFileTypes: true })) {
  if (entry.name.startsWith('.')) continue;
  if (entry.isFile() && entry.name.endsWith('.md')) {
    const meta = frontmatter(`skills/${entry.name}`);
    assert.ok(skillName.test(meta.name ?? ''), `skills/${entry.name}: invalid skill name "${meta.name}"`);
    assert.ok(meta.description, `skills/${entry.name}: description missing`);
  } else if (entry.isDirectory()) {
    const meta = frontmatter(`skills/${entry.name}/SKILL.md`);
    assert.equal(meta.name, entry.name, `skills/${entry.name}/SKILL.md name must match its directory`);
    assert.ok(meta.description, `skills/${entry.name}/SKILL.md: description missing`);
  }
}

// Prompt library: every entry is a non-empty markdown file.
const prompts = readdirSync(join(root, 'prompts')).filter((name) => name.endsWith('.md'));
assert.ok(prompts.length >= 7, 'expected at least 7 prompt documents');
for (const name of prompts) requireFile(`prompts/${name}`);

// DSH resolves a plugin's `@deepseek-ai/*` imports only when they are declared as peers.
const peers = new Set(Object.keys(pkg.peerDependencies ?? {}));
for (const file of ['index.js', 'client.js']) {
  for (const match of read(file).matchAll(/from\s+'(@deepseek-ai\/[^']+)'/gu)) {
    assert.ok(peers.has(match[1]), `${file} imports ${match[1]} but package.json does not list it in peerDependencies`);
  }
}

for (const file of ['index.js', 'client.js']) {
  const result = spawnSync(process.execPath, ['--check', join(root, file)], { encoding: 'utf8' });
  assert.equal(result.error, undefined, `${file}: could not spawn node for the syntax check (${result.error?.code ?? 'unknown'})`);
  assert.equal(result.status, 0, `${file} syntax check failed:\n${result.stderr}`);
}

console.log('manifest ok: ' + pkg.name + '@' + pkg.version);
