import React from 'react';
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
    <AbsoluteFill style={{ backgroundColor: {{BG}}, color: '#ffffff', fontFamily: 'Arial, sans-serif', overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: `radial-gradient(circle at 28% 20%, {{ACCENT}}55, transparent 42%), radial-gradient(circle at 78% 76%, {{ACCENT2}}44, transparent 46%)`, opacity: glow }} />
      <Sequence from={0} durationInFrames={{{TITLE_DURATION}}} name="标题">
        <div style={{ position: 'absolute', left: '8%', right: '8%', top: portrait ? '30%' : '28%', transform: `translateY(${lift}px)`, opacity: fade * exit, display: 'flex', flexDirection: 'column', gap: portrait ? 34 : 24 }}>
          <div style={{ width: portrait ? 110 : 86, height: 8, backgroundColor: {{ACCENT}}, borderRadius: 8 }} />
          <div style={{ fontSize: portrait ? Math.round(width * 0.12) : Math.round(width * 0.075), lineHeight: 1.02, fontWeight: 800, letterSpacing: '-0.04em', whiteSpace: 'pre-wrap', textShadow: `0 0 38px {{ACCENT}}66` }}>@@TEXT@@</div>
        </div>
      </Sequence>
      <Sequence from={{{SUB_FROM}}} durationInFrames={{{SUB_DURATION}}} name="副标题">
        <div style={{ position: 'absolute', left: '8%', right: '8%', top: portrait ? '48%' : '46%', fontSize: portrait ? 34 : 28, lineHeight: 1.4, color: '#cdd6f4', maxWidth: portrait ? '92%' : '72%', opacity: fade }}>@@SUBTITLE@@</div>
      </Sequence>
      <div style={{ position: 'absolute', left: '8%', right: '8%', bottom: '8%', display: 'flex', justifyContent: 'space-between', color: {{ACCENT}}, fontSize: 16, letterSpacing: '0.2em', opacity: 0.8 }}>
        <span>REMOTION · CODE VIDEO</span><span>{String(Math.round(durationInFrames / fps)).padStart(2, '0')}s</span>
      </div>
    </AbsoluteFill>
  );
};
