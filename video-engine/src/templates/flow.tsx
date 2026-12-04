// Sequence-shaped explanations: process_flow, cycle, timeline, cause_effect.
// Upgraded with 3D perspective depth, continuous active-step focus, and synchronized SceneIllustration3D visual props.
import React from 'react';
import {C, accent} from '../lib/theme';
import {ease, tween} from '../lib/anim';
import {fitSize, list, pairs, str, useScene} from '../components/scene';
import {Arrow, Card, Dot, Layer, Text} from '../components/ui';
import {SceneIllustration3D, Sphere3D} from '../components/Visuals3D';

const GAP = 44;

export const ProcessFlow: React.FC = () => {
  const {params, scene, startOf, appear, frame, fps, activeSentence, currentBeatAction} = useScene();
  const steps = list(params.steps).slice(0, 6);
  const n = steps.length;
  const w = Math.floor((1728 - GAP * (n - 1)) / Math.max(1, n));
  const h = 230;
  const y = 225;
  const starts = steps.map((_, i) => startOf(i, n));
  // Active card stays highlighted in turn even after all cards have appeared.
  const entered = starts.reduce((a, s, i) => (frame >= s ? i : a), -1);
  const cycleFocus = Math.min(n - 1, Math.floor((activeSentence / Math.max(1, scene.sentences.length)) * n));
  const active = entered < n - 1 ? entered : Math.max(entered, cycleFocus);
  const visualHint = `${scene.title} ${steps[Math.max(0, active)] ?? ''} ${currentBeatAction}`;

  return (
    <>
      <Layer>
        {steps.slice(1).map((_, i) => {
          const x1 = 96 + (i + 1) * w + i * GAP + 6;
          const p = appear(starts[i + 1] - 8, Math.round(fps * 0.4));
          return <Arrow key={i} x1={x1} y1={y + h / 2} x2={x1 + GAP - 12} y2={y + h / 2} p={p} color={C.indigo} width={7} head={20} />;
        })}
      </Layer>
      {steps.map((s, i) => {
        const p = appear(starts[i]);
        const a = accent(i);
        const on = i === active;
        const tiltY = (i - (n - 1) / 2) * -2.8;
        return (
          <Card
            key={i}
            x={96 + i * (w + GAP)}
            y={y + (1 - p) * 28}
            w={w}
            h={h}
            opacity={p}
            active={on}
            tiltY={tiltY}
            fill={on ? a.solid : a.soft}
            border={a.solid}
            style={{display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, textAlign: 'center'}}
          >
            <Dot n={i + 1} size={48} fill={on ? C.white : a.solid} color={on ? a.solid : C.white} />
            <Text size={fitSize(s, n > 4 ? 26 : 32, 20, 18)} weight={700} color={on ? C.white : C.ink} align="center">{s}</Text>
          </Card>
        );
      })}
      {/* Cinematic Visual Stage below steps so the scene visually demonstrates each step as narration continues */}
      <Card
        x={220}
        y={490}
        w={1488}
        h={295}
        opacity={appear(8)}
        fill="rgba(255,255,255,0.9)"
        border={C.indigoSoft}
        style={{display: 'flex', alignItems: 'center', gap: 44, padding: '18px 44px'}}
      >
        <div style={{flex: 'none', width: 280, display: 'flex', justifyContent: 'center'}}>
          <SceneIllustration3D hint={visualHint} frame={frame} fps={fps} size={235} primary={accent(Math.max(0, active)).solid} secondary={C.teal} />
        </div>
        <div style={{flex: 1, display: 'flex', flexDirection: 'column', gap: 10}}>
          <Text size={21} weight={800} color={accent(Math.max(0, active)).solid}>
            {active >= 0 ? `STEP ${active + 1}: ${steps[active]?.toUpperCase()}` : 'VISUAL OVERVIEW'}
          </Text>
          <Text size={fitSize(currentBeatAction || steps[Math.max(0, active)] || scene.title, 34, 24, 60)} weight={700} color={C.ink}>
            {currentBeatAction || steps[Math.max(0, active)] || scene.title}
          </Text>
        </div>
      </Card>
    </>
  );
};

export const Cycle: React.FC = () => {
  const {params, startOf, appear, frame, fps, dur, activeSentence, scene} = useScene();
  const steps = list(params.steps).slice(0, 6);
  const n = steps.length;
  const cx = 960, cy = 490, r = n > 4 ? 215 : 200;
  const pos = steps.map((_, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return {x: cx + Math.cos(a) * r * 1.65, y: cy + Math.sin(a) * r, a};
  });
  const starts = steps.map((_, i) => startOf(i, n));
  const allIn = (starts[n - 1] ?? 0) + Math.round(fps * 0.6);
  const lap = Math.max(fps * 3, Math.round((dur - allIn) / 2));
  const t = frame > allIn ? ((frame - allIn) % lap) / lap : 0;
  const seg = t * n;
  const k = Math.floor(seg) % n;
  const f = seg - Math.floor(seg);
  const focusIdx = frame > allIn ? k : Math.min(n - 1, Math.floor((activeSentence / Math.max(1, scene.sentences.length)) * n));

  const edge = (a: {x: number; y: number}, b: {x: number; y: number}, hw: number, hh: number, gap: number) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const u = Math.min(hw / Math.max(1e-6, Math.abs(dx)), hh / Math.max(1e-6, Math.abs(dy)));
    const len = Math.hypot(dx, dy);
    const kLen = u + gap / Math.max(1, len);
    return {x: a.x + dx * kLen, y: a.y + dy * kLen};
  };
  const segs = pos.map((p, i) => {
    const q = pos[(i + 1) % n];
    return {s: edge(p, q, 165, 52, 12), e: edge(q, p, 165, 52, 12)};
  });
  const mk = segs[k] ?? segs[0];
  return (
    <>
      <Layer>
        <ellipse cx={cx} cy={cy} rx={r * 1.65} ry={r} fill="none" stroke="rgba(59,76,202,0.16)" strokeWidth={6} strokeDasharray="6 14" strokeLinecap="round" />
        {pos.map((p, i) => {
          const j = (i + 1) % n;
          const {s, e} = segs[i];
          const pr = appear((j === 0 ? starts[n - 1] + 10 : starts[j]) - 6, Math.round(fps * 0.4));
          return <Arrow key={i} x1={s.x} y1={s.y} x2={e.x} y2={e.y} p={pr} color={C.indigo} width={6} head={20} />;
        })}
        {frame > allIn && mk ? <circle cx={mk.s.x + (mk.e.x - mk.s.x) * ease.inOutSine(f)} cy={mk.s.y + (mk.e.y - mk.s.y) * ease.inOutSine(f)} r={14} fill={C.amber} stroke={C.ink} strokeWidth={3} /> : null}
      </Layer>
      {/* Central 3D core representing continuous iteration */}
      <div style={{position: 'absolute', left: cx - 64, top: cy - 64, opacity: appear(6)}}>
        <Sphere3D size={128} color={C.indigo} accent={C.amber} frame={frame} label="LOOP" />
      </div>
      {steps.map((s, i) => {
        const p = appear(starts[i]);
        const a = accent(i);
        const on = i === focusIdx;
        return (
          <Card
            key={i}
            x={pos[i].x - 165}
            y={pos[i].y - 52 + (1 - p) * 20}
            w={330}
            h={104}
            opacity={p}
            active={on}
            fill={on ? a.solid : a.soft}
            border={a.solid}
            style={{display: 'flex', alignItems: 'center', gap: 14, padding: '8px 18px'}}
          >
            <Dot n={i + 1} size={46} fill={on ? C.white : a.solid} color={on ? a.solid : C.white} />
            <Text size={fitSize(s, 28, 20, 15)} weight={700} color={on ? C.white : C.ink} align="left">{s}</Text>
          </Card>
        );
      })}
    </>
  );
};

export const Timeline: React.FC = () => {
  const {params, startOf, appear, frame, fps, dur, currentBeatAction, scene} = useScene();
  const events = pairs(params.events).slice(0, 6);
  const n = events.length;
  const x0 = 200, x1 = 1720, y = 490;
  const starts = events.map((_, i) => startOf(i, n));
  const lineP = tween(frame, 4, Math.max(20, (starts[n - 1] ?? 60) + fps * 0.4), 0, 1, ease.inOutCubic);
  const travel = tween(frame, 10, Math.max(fps * 2, dur - 24), 0, 1, ease.inOutSine);
  const activeIdx = Math.min(n - 1, Math.floor(travel * n));
  const markerX = x0 + (x1 - x0) * travel;

  return (
    <>
      <Layer>
        <line x1={x0 - 40} y1={y} x2={x0 - 40 + (x1 - x0 + 80) * lineP} y2={y} stroke={C.ink} strokeWidth={8} strokeLinecap="round" />
        {events.map((_, i) => {
          const x = n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1);
          const p = appear(starts[i], 12);
          const up = i % 2 === 0;
          return (
            <g key={i}>
              <line x1={x} y1={y} x2={x} y2={y + (up ? -68 : 68) * p} stroke={accent(i).solid} strokeWidth={5} />
              <circle cx={x} cy={y} r={18 * p} fill={accent(i).solid} stroke={C.white} strokeWidth={5} />
            </g>
          );
        })}
        <circle cx={markerX} cy={y} r={14} fill={C.amber} stroke={C.ink} strokeWidth={4} />
      </Layer>
      {/* Dynamic 2D/3D prop inset at top right reflecting current sentence beat */}
      <div style={{position: 'absolute', right: 96, top: 180, opacity: appear(6)}}>
        <SceneIllustration3D hint={`${scene.title} ${events[activeIdx]?.note ?? ''} ${currentBeatAction}`} frame={frame} fps={fps} size={175} />
      </div>
      {events.map((e, i) => {
        const x = n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1);
        const up = i % 2 === 0;
        const p = appear(starts[i] + 6);
        const w = Math.min(430, Math.floor(1728 / Math.max(1, n)) + 70);
        const a = accent(i);
        const cardX = Math.max(96, Math.min(1824 - w, x - w / 2));
        const on = i === activeIdx;
        return (
          <Card
            key={i}
            x={cardX}
            y={(up ? y - 68 - 205 : y + 68) + (up ? -1 : 1) * (1 - p) * 20}
            w={w}
            h={205}
            opacity={p}
            active={on}
            tiltY={(i % 2 === 0 ? 1 : -1) * 2.5}
            fill={on ? a.solid : a.soft}
            border={a.solid}
            style={{display: 'flex', flexDirection: 'column', gap: 8, justifyContent: 'center'}}
          >
            <Text size={fitSize(e.label, 30, 22, 18)} weight={800} color={on ? C.white : a.solid}>{e.label}</Text>
            {e.note ? <Text size={fitSize(e.note, 23, 18, 60)} weight={500} color={on ? 'rgba(255,255,255,0.92)' : C.inkSoft}>{e.note}</Text> : null}
          </Card>
        );
      })}
    </>
  );
};

export const CauseEffect: React.FC = () => {
  const {params, startOf, appear, fps, frame, activeSentence, scene, currentBeatAction} = useScene();
  const cause = str(params.cause);
  const effects = list(params.effects).slice(0, 5);
  const n = effects.length;
  const h = Math.min(125, Math.floor(540 / Math.max(1, n)) - 14);
  const top = 230, gap = n > 1 ? Math.min(150, Math.floor((560 - h) / (n - 1))) : 0;
  const ys = effects.map((_, i) => top + (560 - h - gap * (n - 1)) / 2 + gap * i);
  const cp = appear(startOf(0, n + 1));
  const activeEff = Math.min(n - 1, Math.max(0, Math.floor((activeSentence / Math.max(1, scene.sentences.length)) * n)));

  return (
    <>
      <Layer>
        {effects.map((_, i) => {
          const p = appear(startOf(i + 1, n + 1) - 8, Math.round(fps * 0.45));
          return <Arrow key={i} x1={650} y1={505} x2={1020} y2={ys[i] + h / 2} p={p} color={i === activeEff ? C.indigo : C.amber} width={i === activeEff ? 10 : 7} head={24} />;
        })}
      </Layer>
      <Card
        x={96}
        y={255 + (1 - cp) * 24}
        w={540}
        h={500}
        opacity={cp}
        tiltY={4}
        fill={C.amberSoft}
        border={C.amber}
        style={{display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, textAlign: 'center'}}
      >
        <SceneIllustration3D hint={`${cause} ${currentBeatAction}`} frame={frame} fps={fps} size={215} primary={C.amber} secondary={C.indigo} />
        <Text size={24} weight={800} color="#8A5A00">CAUSE / CHANGE</Text>
        <Text size={fitSize(cause, 36, 24, 38)} weight={800} align="center">{cause}</Text>
      </Card>
      {effects.map((e, i) => {
        const p = appear(startOf(i + 1, n + 1));
        const a = accent(i + 1);
        const on = i === activeEff;
        return (
          <Card
            key={i}
            x={1030 + (1 - p) * 40}
            y={ys[i]}
            w={794}
            h={h}
            opacity={p}
            active={on}
            tiltY={-3.5}
            fill={on ? a.solid : a.soft}
            border={a.solid}
            style={{display: 'flex', alignItems: 'center', gap: 18, padding: '8px 24px'}}
          >
            <Dot n={i + 1} size={48} fill={on ? C.white : a.solid} color={on ? a.solid : C.white} />
            <Text size={fitSize(e, 32, 22, 42)} weight={700} color={on ? C.white : C.ink}>{e}</Text>
          </Card>
        );
      })}
    </>
  );
};
