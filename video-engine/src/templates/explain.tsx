// Idea-shaped explanations: concept_intro, equation_walkthrough, real_life_example, labeled_diagram, experiment_demo, animated_illustration.
// Upgraded with cinematic 3D stage lighting, semantic 2D+3D props, and sentence-synced worked step cards so no scene sits frozen.
import React from 'react';
import {C, accent} from '../lib/theme';
import {fitSize, list, pairs, str, useScene} from '../components/scene';
import {Arrow, Card, Dot, Layer, Tag, Text} from '../components/ui';
import {Cube3D, SceneIllustration3D, Sphere3D, hasIllustration} from '../components/Visuals3D';
import {LineMotionDemo, hasLineDemo} from './line-demo';
import {ConceptIntroScene} from '../intro/ConceptIntroScene';

// The introduction is drawn by the concept-introduction system (src/intro): the picture is chosen from the chapter's own words, not fixed.
export const ConceptIntro: React.FC = ConceptIntroScene;

export const EquationWalkthrough: React.FC = () => {
  const {params, startOf, appear, frame, fps, scene, currentBeatAction, activeSentence, focus} = useScene();
  const expr = str(params.expression);
  const terms = pairs(params.terms).slice(0, 6);
  const n = terms.length;
  const size = Math.min(130, Math.floor(1420 / Math.max(6, expr.length * 0.62)));
  const ep = appear(4);
  const parsed = terms.map((t) => {
    const m = t.label.match(/^(.+?)\s*[(\[](.+)[)\]]\s*$/);
    return {symbol: (m ? m[1] : t.label).trim(), name: m ? m[2].trim() : '', note: t.note};
  });
  const spans = parsed.map((t) => {
    const i = expr.indexOf(t.symbol);
    return i >= 0 ? {from: i, to: i + t.symbol.length} : null;
  });
  const starts = terms.map((_, i) => startOf(i, n));
  const chars = Array.from(expr);
  const cardW = Math.floor((1728 - 28 * (n - 1)) / Math.max(1, n));
  const litTerms = focus ? focus.slots.filter((s) => s >= 0 && s < n) : [];
  const activeIdx = focus ? (litTerms.length ? litTerms[litTerms.length - 1] : -1) : Math.min(n - 1, Math.floor((activeSentence / Math.max(1, scene.sentences.length)) * n));
  const caption = focus ? focus.action : currentBeatAction;
  const mentionsTerm = (i: number) => caption.toLowerCase().includes(parsed[i].symbol.toLowerCase()) || caption.toLowerCase().includes(parsed[i].name.toLowerCase());
  // The caption is shown only when it says something the term cards do not already say.
  const showCaption = caption.trim() !== '' && !parsed.some((t, i) => t.note.trim().toLowerCase() === caption.trim().toLowerCase() || (i === activeIdx && t.name !== '' && t.name.toLowerCase() === caption.trim().toLowerCase()));

  return (
    <>
      <div style={{position: 'absolute', left: 96, top: 195, width: 1728, height: 185, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: ep, transform: `perspective(1000px) rotateX(${(1 - ep) * 14}deg) scale(${0.94 + 0.06 * ep})`}}>
        <div style={{display: 'flex', alignItems: 'center', background: C.white, border: `3.5px solid ${C.indigo}`, borderRadius: 28, padding: '10px 56px', boxShadow: '0 16px 36px rgba(27,31,59,0.16)'}}>
          {chars.map((ch, ci) => {
            const ti = spans.findIndex((s) => s && ci >= s.from && ci < s.to);
            const on = ti >= 0 && (appear(starts[ti], 10) > 0.05 || ti === activeIdx);
            return (
              <span key={ci} style={{fontFamily: 'Inter, sans-serif', fontWeight: 800, fontSize: size, color: on ? accent(ti).solid : C.ink, background: on ? accent(ti).soft : 'transparent', borderRadius: 12, padding: '0 4px', whiteSpace: 'pre'}}>
                {ch}
              </span>
            );
          })}
        </div>
      </div>
      {parsed.map((t, i) => {
        const p = appear(starts[i]);
        const a = accent(i);
        const on = focus ? litTerms.includes(i) : frame >= starts[i] && (i === activeIdx || frame < starts[i] + fps * 3);
        return (
          <Card
            key={i}
            x={96 + i * (cardW + 28)}
            y={400 + (1 - p) * 28}
            w={cardW}
            h={225}
            opacity={p}
            active={on}
            tiltY={(i - (n - 1) / 2) * -3}
            fill={on ? a.solid : a.soft}
            border={a.solid}
            style={{display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center', justifyContent: 'center', textAlign: 'center'}}
          >
            <Text size={fitSize(t.symbol, n > 4 ? 54 : 70, 32, 4)} weight={800} color={on ? C.white : a.solid} align="center">{t.symbol}</Text>
            {t.name ? <Text size={fitSize(t.name, n > 4 ? 26 : 32, 20, 16)} weight={800} color={on ? C.white : C.ink} align="center">{t.name}</Text> : null}
            {t.note ? <Text size={fitSize(t.note, n > 4 ? 21 : 24, 17, 46)} weight={500} color={on ? 'rgba(255,255,255,0.9)' : C.inkSoft} align="center">{t.note}</Text> : null}
          </Card>
        );
      })}
      {showCaption && caption.trim() !== '' ? (
        <Card x={180} y={655} w={1560} h={120} opacity={appear(starts[Math.max(0, activeIdx)] ?? 10)} fill="rgba(255,255,255,0.12)" border="rgba(124,140,255,0.5)" style={{display: 'flex', alignItems: 'center', gap: 28, padding: '8px 34px'}}>
          {activeIdx >= 0 && parsed[activeIdx] ? <Text size={26} weight={800} color={accent(activeIdx).solid}>{parsed[activeIdx].symbol}</Text> : null}
          <Text size={fitSize(caption, 32, 22, 64)} weight={700} color={C.white}>{caption}</Text>
        </Card>
      ) : null}
    </>
  );
};

export const RealLifeExample: React.FC = () => {
  const {params, beat, appear, fps, frame, onScreenText, activeSentence, scene, currentBeatAction} = useScene();
  const scenario = str(params.scenario), links = str(params.connects_to);
  const a = appear(beat(0)), b = appear(beat(Math.max(1, scene.beats.length - 1)));
  const steps = onScreenText.length > 0 ? onScreenText : [currentBeatAction || 'Observe the situation'];
  const activeStep = Math.min(steps.length - 1, Math.floor((activeSentence / Math.max(1, scene.sentences.length)) * steps.length));

  return (
    <>
      <Layer>
        <Arrow x1={658} y1={495} x2={722} y2={495} p={appear(beat(0) + 12, Math.round(fps * 0.4))} color={C.teal} width={8} head={22} />
        <Arrow x1={1200} y1={495} x2={1264} y2={495} p={appear(beat(Math.max(1, scene.beats.length - 1)) - 8, Math.round(fps * 0.4))} color={C.indigo} width={8} head={22} />
      </Layer>
      {/* Left: Real Scenario 3D Diorama */}
      <Card x={96} y={225 + (1 - a) * 24} w={560} h={550} opacity={a} tiltY={3.5} fill={C.tealSoft} border={C.teal} style={{display: 'flex', flexDirection: 'column', gap: 18, alignItems: 'center', justifyContent: 'center', textAlign: 'center'}}>
        <Tag text="Everyday Example" fill={C.white} color="#0B5E55" border={C.teal} />
        <SceneIllustration3D hint={`${scenario} ${currentBeatAction}`} frame={frame} fps={fps} size={230} primary={C.teal} secondary={C.amber} />
        <Text size={fitSize(scenario, 31, 22, 68)} weight={700} align="center">{scenario}</Text>
      </Card>
      {/* Middle: Step-by-Step Worked Calculations / Highlights synced to each sentence */}
      <Card x={726} y={225} w={470} h={550} opacity={appear(beat(0) + 8)} fill={C.white} border={C.amber} style={{display: 'flex', flexDirection: 'column', gap: 12, justifyContent: 'center'}}>
        <Text size={20} weight={800} color="#8A5A00" align="center">STEP-BY-STEP WALKTHROUGH</Text>
        {steps.map((st, idx) => {
          const sp = appear(beat(Math.min(idx, scene.beats.length - 1)));
          const on = idx === activeStep;
          const col = accent(idx);
          return (
            <div key={idx} style={{opacity: sp, background: on ? col.solid : col.soft, border: `2px solid ${col.solid}`, borderRadius: 16, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12, transform: `scale(${on ? 1.03 : 0.98})`}}>
              <Dot n={idx + 1} size={36} fill={on ? C.white : col.solid} color={on ? col.solid : C.white} />
              <Text size={fitSize(st, 24, 18, 34)} weight={700} color={on ? C.white : C.ink}>{st}</Text>
            </div>
          );
        })}
      </Card>
      {/* Right: Scientific Takeaway */}
      <Card x={1264 + (1 - b) * 28} y={225} w={560} h={550} opacity={Math.max(0.45, b)} tiltY={-3.5} active={b > 0.7} fill={C.indigoSoft} border={C.indigo} style={{display: 'flex', flexDirection: 'column', gap: 20, alignItems: 'center', justifyContent: 'center', textAlign: 'center'}}>
        <Text size={21} weight={800} color={C.indigo}>KEY SCIENTIFIC TAKEAWAY</Text>
        <Sphere3D size={150} color={C.indigo} accent={C.amber} frame={frame} label="IDEA" />
        <Text size={fitSize(links, 34, 23, 52)} weight={800} align="center">{links}</Text>
      </Card>
    </>
  );
};

export const LabeledDiagram: React.FC = () => {
  const {params, startOf, appear, frame, fps, activeSentence, scene, currentBeatAction, focus} = useScene();
  const subject = str(params.subject);
  const parts = pairs(params.parts).slice(0, 6);
  const n = parts.length;
  const cp = appear(4);
  const cx = 960, cy = 495;
  const slotY = (k: number, cnt: number) => 225 + (420 * (cnt === 1 ? 0.5 : k / (cnt - 1)));
  const left = parts.map((p, i) => ({p, i})).filter((x) => x.i % 2 === 0);
  const right = parts.map((p, i) => ({p, i})).filter((x) => x.i % 2 === 1);
  const place = (i: number) => {
    const isLeft = i % 2 === 0;
    const group = isLeft ? left : right;
    const k = group.findIndex((x) => x.i === i);
    return {isLeft, y: slotY(k, group.length)};
  };
  const litParts = focus ? focus.slots.filter((s) => s >= 0 && s < n) : [];
  const activePart = focus ? (litParts.length ? litParts[litParts.length - 1] : -1) : Math.min(n - 1, Math.floor((activeSentence / Math.max(1, scene.sentences.length)) * n));

  return (
    <>
      <Layer>
        <ellipse cx={cx} cy={cy} rx={235} ry={210} fill="rgba(255,255,255,0.92)" stroke={C.indigo} strokeWidth={5} opacity={cp} />
        <ellipse cx={cx} cy={cy} rx={255} ry={228} fill="none" stroke={C.teal} strokeWidth={2.5} strokeDasharray="8 10" opacity={cp * 0.5} />
        {parts.map((_, i) => {
          const {isLeft, y} = place(i);
          const p = appear(startOf(i, n), Math.round(fps * 0.5));
          const x1 = isLeft ? 96 + 460 : 1824 - 460, tx = isLeft ? cx - 170 : cx + 170, ty = cy + ((y + 60 - cy) * 0.5);
          return <line key={i} x1={x1} y1={y + 60} x2={x1 + (tx - x1) * p} y2={y + 60 + (ty - y - 60) * p} stroke={accent(i).solid} strokeWidth={i === activePart ? 7 : 4.5} strokeDasharray="3 9" strokeLinecap="round" />;
        })}
      </Layer>
      <div style={{position: 'absolute', left: cx - 190, top: cy - 160, width: 380, textAlign: 'center', opacity: cp, display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
        <SceneIllustration3D hint={`${subject} ${currentBeatAction}`} frame={frame} fps={fps} size={230} primary={C.indigo} secondary={C.teal} />
        <Text size={fitSize(subject, 30, 21, 24)} weight={800} align="center" style={{marginTop: 8}}>{subject}</Text>
      </div>
      {parts.map((p, i) => {
        const {isLeft, y} = place(i);
        const pr = appear(startOf(i, n));
        const a = accent(i);
        const on = i === activePart;
        return (
          <Card key={i} x={(isLeft ? 96 : 1824 - 460) + (isLeft ? -1 : 1) * (1 - pr) * 30} y={y} w={460} h={124} opacity={pr} active={on} tiltY={isLeft ? 3 : -3} fill={on ? a.solid : a.soft} border={a.solid} style={{display: 'flex', flexDirection: 'column', gap: 4, justifyContent: 'center', padding: '8px 20px'}}>
            <Text size={fitSize(p.label, 28, 21, 24)} weight={800} color={on ? C.white : a.solid}>{p.label}</Text>
            {p.note ? <Text size={fitSize(p.note, 21, 16, 56)} weight={500} color={on ? 'rgba(255,255,255,0.92)' : C.inkSoft}>{p.note}</Text> : null}
          </Card>
        );
      })}
    </>
  );
};

export const ExperimentDemo: React.FC = () => {
  const {params, startOf, appear, frame, fps, activeSentence, scene} = useScene();
  // A journey along a line (distance, displacement, speed) is shown as a real demonstration; any other experiment keeps the three cards below.
  if (hasLineDemo(params)) return <LineMotionDemo />;
  const setup = list(params.setup).slice(0, 5);
  const observe = str(params.observe), conclusion = str(params.conclusion);
  const n = setup.length;
  const total = n + 2;
  const sp = appear(4);
  const op = appear(startOf(n, total));
  const cp = appear(startOf(n + 1, total));
  const stageFocus = Math.min(2, Math.floor((activeSentence / Math.max(1, scene.sentences.length)) * 3));
  return (
    <>
      <Card x={96} y={220} w={620} h={560} opacity={sp} tiltY={3} active={stageFocus === 0} fill={C.white} border={C.indigo}>
        <Text size={24} weight={800} color={C.indigo}>1. SET UP</Text>
        {setup.map((s, i) => {
          const p = appear(startOf(i, total));
          return (
            <div key={i} style={{display: 'flex', alignItems: 'center', gap: 14, marginTop: 18, opacity: p, transform: `translateX(${(1 - p) * -24}px)`}}>
              <Dot n={i + 1} size={44} fill={accent(i).solid} />
              <Text size={fitSize(s, 28, 20, 42)} weight={600}>{s}</Text>
            </div>
          );
        })}
      </Card>
      <Layer>
        <Arrow x1={716} y1={500} x2={776} y2={500} p={op} color={C.inkSoft} width={8} head={22} />
        <Arrow x1={1262} y1={500} x2={1322} y2={500} p={cp} color={C.inkSoft} width={8} head={22} />
      </Layer>
      <Card x={776} y={220 + (1 - op) * 24} w={486} h={560} opacity={op} active={stageFocus === 1} fill={C.tealSoft} border={C.teal} style={{display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center', justifyContent: 'center', textAlign: 'center'}}>
        <Text size={24} weight={800} color="#0B5E55">2. OBSERVE</Text>
        <SceneIllustration3D hint={`${observe} flask experiment`} frame={frame} fps={fps} size={205} primary={C.teal} secondary={C.amber} />
        <Text size={fitSize(observe, 30, 21, 60)} weight={700} align="center">{observe}</Text>
      </Card>
      <Card x={1322 + (1 - cp) * 30} y={220} w={502} h={560} opacity={cp} tiltY={-3} active={stageFocus === 2} fill={C.amberSoft} border={C.amber} style={{display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center', justifyContent: 'center', textAlign: 'center'}}>
        <Text size={24} weight={800} color="#8A5A00">3. WHAT IT SHOWS</Text>
        <Cube3D size={110} color={C.amber} frame={frame} />
        <Text size={fitSize(conclusion, 30, 21, 60)} weight={700} align="center">{conclusion}</Text>
      </Card>
    </>
  );
};

export const AnimatedIllustration: React.FC = () => {
  const {params, startOf, appear, frame, fps, activeSentence, scene, focus} = useScene();
  const subject = str(params.subject);
  const items = pairs(params.items).slice(0, 5);
  const n = items.length;
  const gap = 1728 / Math.max(1, n);
  const starts = items.map((_, i) => startOf(i, n));
  const allIn = (starts[n - 1] ?? 0) + fps;
  const t = frame > allIn ? ((frame - allIn) % (fps * 3)) / (fps * 3) : 0;
  const seg = t * Math.max(1, n - 1);
  const k = Math.min(n - 2, Math.floor(seg));
  const f = seg - Math.floor(seg);
  const cxOf = (i: number) => 96 + gap * i + gap / 2;
  const litItems = focus ? focus.slots.filter((s) => s >= 0 && s < n) : [];
  const focusIdx = focus ? (litItems.length ? litItems[litItems.length - 1] : -1) : Math.min(n - 1, Math.floor((activeSentence / Math.max(1, scene.sentences.length)) * n));

  return (
    <>
      <div style={{position: 'absolute', left: 96, top: 195, width: 1728, textAlign: 'center', opacity: appear(4)}}>
        <Text size={fitSize(subject, 38, 25, 52)} weight={800} color="#D8E2FF" align="center">{subject}</Text>
      </div>
      <Layer>
        {items.slice(1).map((_, i) => (
          <Arrow key={i} x1={cxOf(i) + 115} y1={460} x2={cxOf(i + 1) - 115} y2={460} p={appear(starts[i + 1] - 8, Math.round(fps * 0.4))} color={C.teal} width={6} head={20} />
        ))}
        {frame > allIn && n > 1 && k >= 0 ? <circle cx={cxOf(k) + 115 + (cxOf(k + 1) - cxOf(k) - 230) * (0.5 - 0.5 * Math.cos(Math.PI * f))} cy={460} r={13} fill={C.amber} stroke={C.white} strokeWidth={3} /> : null}
      </Layer>
      {items.map((it, i) => {
        const p = appear(starts[i]);
        const bob = Math.sin((frame + i * 17) / 14) * 7 * p;
        const a = accent(i);
        const on = focus ? litItems.includes(i) : i === focusIdx;
        const picture = hasIllustration(`${it.label} ${it.note}`);
        return (
          <div key={i} style={{position: 'absolute', left: cxOf(i) - gap / 2 + 12, top: 315 + (1 - p) * 38 + bob, width: gap - 24, textAlign: 'center', opacity: p, transform: `scale(${on ? 1.05 : 0.96})`}}>
            <div style={{display: 'flex', justifyContent: 'center'}}>
              <div style={{width: 215, height: 215, borderRadius: 108, background: on ? 'rgba(255,255,255,0.96)' : 'rgba(255,255,255,0.12)', border: `4px solid ${on ? C.amber : a.solid}`, boxShadow: on ? `0 18px 36px ${a.solid}66` : '0 10px 22px rgba(0,0,0,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                {picture ? <SceneIllustration3D hint={`${it.label} ${it.note}`} frame={frame} fps={fps} size={160} primary={a.solid} secondary={C.amber} /> : <Text size={fitSize(it.label, 64, 34, 5)} weight={800} color={on ? C.ink : C.white} align="center">{it.label}</Text>}
              </div>
            </div>
            {picture ? <Text size={fitSize(it.label, 32, 22, 20)} weight={800} color={C.white} align="center" style={{marginTop: 18}}>{it.label}</Text> : null}
            {it.note ? <Text size={fitSize(it.note, 23, 18, 56)} weight={500} color="#C7D2FE" align="center" style={{marginTop: 6}}>{it.note}</Text> : null}
          </div>
        );
      })}
    </>
  );
};
