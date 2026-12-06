import React, {useLayoutEffect, useMemo, useRef} from 'react';
import {AbsoluteFill, Sequence, getStaticFiles, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {Audio} from '@remotion/media';
import {ThreeCanvas} from '@remotion/three';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {BARS, BEATS_PER_BAR, barFrame, beatIndex, framesPerBeat} from './beats';

// 三维场景：一片随拍点起伏的光柱 + 环绕镜头。时间只来自 useCurrentFrame()，不用 useFrame（Remotion 逐帧渲染，不能让画布自己跑时间）。
// 还没运行 scripts/make-audio.mjs 时 public/bgm.wav 不存在，这时静音渲染而不是报错。
const hasBgm = getStaticFiles().some((file) => file.name === 'bgm.wav');

/** 背景色（不带引号的原始值），用来拼 8 位十六进制的半透明色。 */
const BG = {{BG}};
const GRID = 22;
const SPACING = 0.62;

/** 一拍一次的「打点」：本拍内的帧号 → 0 到 1 的快速回弹。 */
const hit = (frame: number, fps: number) => spring({frame, fps, config: {damping: 11, stiffness: 170, mass: 0.6}});

type PulseProps = {
  frame: number;
  fps: number;
  pulse: number;
};

/** 光柱阵列：高度 = 从中心向外扩散的波 + 拍点脉冲，每帧重写一遍实例矩阵。 */
const Pillars: React.FC<PulseProps> = ({frame, fps, pulse}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) {
      return;
    }
    const seconds = frame / fps;
    let index = 0;
    for (let x = 0; x < GRID; x += 1) {
      for (let z = 0; z < GRID; z += 1) {
        const px = (x - (GRID - 1) / 2) * SPACING;
        const pz = (z - (GRID - 1) / 2) * SPACING;
        const distance = Math.sqrt(px * px + pz * pz);
        const wave = Math.sin(distance * 1.6 - seconds * 4.2) * 0.5 + 0.5;
        const height = 0.12 + wave * 0.9 + pulse * 0.9 * Math.max(0, 1 - distance / 7);
        dummy.position.set(px, height / 2, pz);
        dummy.scale.set(0.5, height, 0.5);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
        index += 1;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [frame, fps, pulse, dummy]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, GRID * GRID]}>
      <boxGeometry args={[0.5, 1, 0.5]} />
      <meshStandardMaterial
        color={{ACCENT}}         emissive={{ACCENT}} emissiveIntensity={0.1 + pulse * 0.5}
        roughness={0.45}
        metalness={0.25}
      />
    </instancedMesh>
  );
};

/** 环绕镜头：整段慢慢推近，每拍轻轻一甩。camera 属性只在挂载时生效，所以动画要在这里改 camera 本身。 */
const CameraRig: React.FC<PulseProps & {durationInFrames: number}> = ({frame, durationInFrames, pulse}) => {
  const camera = useThree((state) => state.camera);
  useLayoutEffect(() => {
    const progress = frame / durationInFrames;
    const angle = frame * 0.012 + pulse * 0.03;
    const radius = 11 - progress * 3;
    camera.position.set(Math.sin(angle) * radius, 4.5 - progress * 1.2, Math.cos(angle) * radius);
    camera.lookAt(0, 0.6, 0);
  }, [camera, frame, durationInFrames, pulse]);
  return null;
};

export const Scene: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps, width, height, durationInFrames} = useVideoConfig();
  // 节拍信息：当前拍内回弹的 0→1 值，用来让光柱、灯光、镜头一起「跳」。
  const framesPerBeatValue = framesPerBeat(fps);
  const beat = beatIndex(frame, fps);
  const pulse = hit(frame - beat * framesPerBeatValue, fps);
  // 副标题从倒数第二小节进入，标题在最后一小节淡出：两者都落在小节线上。
  const subFrom = barFrame(Math.max(1, BARS - 2), fps);
  const titleEnd = barFrame(BARS - 1, fps);
  const subFrame = frame - subFrom;
  const enter = spring({frame, fps, config: {damping: 16, stiffness: 120}});
  const lift = interpolate(enter, [0, 1], [42, 0]);
  const fade = interpolate(frame, [0, 14], [0, 1], {extrapolateRight: 'clamp'});
  const subFade = interpolate(subFrame, [0, 12], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const titleExit = interpolate(frame, [titleEnd - 20, titleEnd], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{backgroundColor: {{BG}}, color: '#ffffff', fontFamily: 'Arial, sans-serif', overflow: 'hidden'}}>
      {hasBgm ? <Audio src={staticFile('bgm.wav')} /> : null}
      <ThreeCanvas width={width} height={height} camera={{fov: 50, position: [0, 4.5, 11]}}>
        <color attach="background" args={[{{BG}}]} />
        <fog attach="fog" args={[{{BG}}, 9, 24]} />
        <ambientLight intensity={0.35} />
        <directionalLight position={[6, 10, 4]} intensity={2.2} />
        {/* 中心一盏品红光，每拍闪一下：光柱平时是青色，拍点上带品红边缘。 */}
        <pointLight position={[0, 2.5, 0]} intensity={10 + pulse * 30} distance={22} color={{ACCENT2}} />
        <pointLight position={[-6, 3, -4]} intensity={14} distance={26} color={{ACCENT}} />
        <Pillars frame={frame} fps={fps} pulse={pulse} />
        <CameraRig frame={frame} fps={fps} pulse={pulse} durationInFrames={durationInFrames} />
      </ThreeCanvas>
      {/* 左侧与底部的暗色渐变：给字幕留出可读的区域，不遮住右侧的光柱阵列。 */}
      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          background: `linear-gradient(90deg, ${BG} 0%, ${BG}d9 20%, ${BG}80 42%, transparent 62%), linear-gradient(0deg, ${BG}b3 0%, transparent 16%)`,
        }}
      />
      <Sequence from={0} durationInFrames={titleEnd} name="标题">
        <div style={{position: 'absolute', left: '8%', right: '8%', top: '27%', transform: `translateY(${lift}px) scale(${1 + (1 - pulse) * 0.05})`, opacity: fade * titleExit, display: 'flex', flexDirection: 'column', gap: 24}}>
          <div style={{width: 86, height: 8, backgroundColor: {{ACCENT}}, borderRadius: 8}} />
          <div style={{fontSize: Math.round(width * 0.075), lineHeight: 1.02, fontWeight: 800, letterSpacing: '-0.04em', whiteSpace: 'pre-wrap', textShadow: `0 0 38px {{ACCENT}}66`}}>@@TEXT@@</div>
        </div>
      </Sequence>
      <Sequence from={subFrom} durationInFrames={durationInFrames - subFrom} name="副标题">
        <div style={{position: 'absolute', left: '8%', right: '8%', top: '46%', fontSize: 28, lineHeight: 1.4, color: '#cdd6f4', maxWidth: '72%', opacity: subFade, transform: `translateY(${(1 - subFade) * 18}px)`}}>@@SUBTITLE@@</div>
      </Sequence>
      <div style={{position: 'absolute', left: '8%', right: '8%', bottom: '8%', display: 'flex', justifyContent: 'space-between', color: {{ACCENT}}, fontSize: 16, letterSpacing: '0.2em', opacity: 0.8}}>
        <span>REMOTION · THREE.JS · CODE VIDEO</span>
        <span style={{display: 'flex', gap: 10}}>
          {Array.from({length: BEATS_PER_BAR}, (_, index) => (
            <span key={index} style={{opacity: index === beat % BEATS_PER_BAR ? 1 : 0.25}}>●</span>
          ))}
        </span>
        <span>{String(Math.round(durationInFrames / fps)).padStart(2, '0')}s</span>
      </div>
    </AbsoluteFill>
  );
};
