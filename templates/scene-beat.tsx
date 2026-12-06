import React from 'react';
import { AbsoluteFill, Easing, Sequence, getStaticFiles, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Audio } from '@remotion/media';
import { BARS, BEATS_PER_BAR, barFrame, barIndex, beatIndex, framesPerBeat } from './beats';

// 还没运行 scripts/make-audio.mjs 时 public/bgm.wav 不存在，这时静音渲染而不是报错。
const hasBgm = getStaticFiles().some((file) => file.name === 'bgm.wav');

/** 一拍一次的「打点」：本拍内的帧号 → 0 到 1 的快速回弹，用来做脉冲。 */
const hit = (frame: number, fps: number) => spring({ frame, fps, config: { damping: 11, stiffness: 170, mass: 0.6 } });

export const Scene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const portrait = height > width;
  // 节拍信息：frame 所在的拍、小节，以及两个随拍点回弹的 0→1 值。
  const framesPerBeatValue = framesPerBeat(fps);
  const beat = beatIndex(frame, fps);
  const onBeat = hit(frame - beat * framesPerBeatValue, fps);
  const onBar = hit(frame - barIndex(frame, fps) * BEATS_PER_BAR * framesPerBeatValue, fps);
  // 小节第一拍跳得高一些，其余拍只轻轻一颤。
  const bump = (1 - onBeat) * (beat % BEATS_PER_BAR === 0 ? 0.1 : 0.045);
  // 副标题从倒数第二小节进入，标题在最后一小节淡出：两者都落在小节线上。
  const subFrom = barFrame(Math.max(1, BARS - 2), fps);
  const titleEnd = barFrame(BARS - 1, fps);
  const subFrame = frame - subFrom;
  const enter = spring({ frame, fps, config: { damping: 16, stiffness: 120 } });
  const lift = interpolate(enter, [0, 1], [42, 0]);
  const fade = interpolate(frame, [0, 14], [0, 1], { extrapolateRight: 'clamp' });
  const subFade = interpolate(subFrame, [0, 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const titleExit = interpolate(frame, [titleEnd - 20, titleEnd], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const glow = interpolate(frame, [0, durationInFrames], [0.4, 1], { easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ backgroundColor: {{BG}}, color: '#ffffff', fontFamily: 'Arial, sans-serif', overflow: 'hidden' }}>
      {hasBgm ? <Audio src={staticFile('bgm.wav')} /> : null}
      <AbsoluteFill style={{ background: `radial-gradient(circle at 28% 20%, {{ACCENT}}55, transparent 42%), radial-gradient(circle at 78% 76%, {{ACCENT2}}44, transparent 46%)`, opacity: glow + (1 - onBeat) * 0.25 }} />
      <Sequence from={0} durationInFrames={titleEnd} name="标题">
        <div style={{ position: 'absolute', left: '8%', right: '8%', top: portrait ? '30%' : '28%', transform: `translateY(${lift}px) scale(${1 + bump})`, opacity: fade * titleExit, display: 'flex', flexDirection: 'column', gap: portrait ? 34 : 24 }}>
          <div style={{ width: portrait ? 110 : 86, height: 8, backgroundColor: {{ACCENT}}, borderRadius: 8, transform: `scaleX(${0.55 + onBar * 0.45})`, transformOrigin: 'left center' }} />
          <div style={{ fontSize: portrait ? Math.round(width * 0.12) : Math.round(width * 0.075), lineHeight: 1.02, fontWeight: 800, letterSpacing: '-0.04em', whiteSpace: 'pre-wrap', textShadow: `0 0 38px {{ACCENT}}66` }}>@@TEXT@@</div>
        </div>
      </Sequence>
      <Sequence from={subFrom} durationInFrames={durationInFrames - subFrom} name="副标题">
        <div style={{ position: 'absolute', left: '8%', right: '8%', top: portrait ? '48%' : '46%', fontSize: portrait ? 34 : 28, lineHeight: 1.4, color: '#cdd6f4', maxWidth: portrait ? '92%' : '72%', opacity: subFade, transform: `translateY(${(1 - subFade) * 18}px)` }}>@@SUBTITLE@@</div>
      </Sequence>
      <div style={{ position: 'absolute', left: '8%', right: '8%', bottom: '8%', display: 'flex', justifyContent: 'space-between', color: {{ACCENT}}, fontSize: 16, letterSpacing: '0.2em', opacity: 0.8 }}>
        <span>REMOTION · CODE VIDEO</span>
        <span style={{ display: 'flex', gap: 10 }}>
          {Array.from({ length: BEATS_PER_BAR }, (_, index) => (
            <span key={index} style={{ opacity: index === beat % BEATS_PER_BAR ? 1 : 0.25, transform: `scale(${index === beat % BEATS_PER_BAR ? 1 + bump : 1})` }}>●</span>
          ))}
        </span>
        <span>{String(Math.round(durationInFrames / fps)).padStart(2, '0')}s</span>
      </div>
    </AbsoluteFill>
  );
};
