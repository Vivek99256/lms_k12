// Contrast-shaped explanations: comparison, misconception_fix, whiteboard_sort, model_simplification.
// Enhanced with 3D card perspective depth, active beat spotlighting, and dynamic 2D+3D illustrations.
import React from 'react';
import {C} from '../lib/theme';
import {ease, tween} from '../lib/anim';
import {fitSize, list, side, str, useScene} from '../components/scene';
import {Arrow, Card, Cross, Dot, Layer, Text, Tick} from '../components/ui';
import {Cube3D, SceneIllustration3D} from '../components/Visuals3D';

export const Comparison: React.FC = () => {
  const {params, startOf, appear, frame, fps, activeSentence, scene, currentBeatAction} = useScene();
  const L = side(params.left), R = side(params.right);
  const rows = Math.max(L.items.length, R.items.length, 1);
  const total = 2 + L.items.length + R.items.length;
  const panelW = 800, top = 210;
  const rowH = Math.min(104, Math.floor(380 / rows));
  const h = Math.min(540, 145 + rows * rowH);
  const panels = [
    {s: L, x: 96, a: C.indigo, soft: C.indigoSoft, tilt: 3.5},
    {s: R, x: 1024, a: C.teal, soft: C.tealSoft, tilt: -3.5},
  ];
  let counter = 2;
  const itemStart: number[][] = [[], []];
  for (let r = 0; r < rows; r++) {
    for (let p = 0; p < 2; p++) {
      if (r < panels[p].s.items.length) itemStart[p][r] = startOf(counter++, total);
    }
  }
  const vs = appear(startOf(1, total));
  const activeSide = activeSentence % 2;

  return (
    <>
      {panels.map((p, pi) => {
        const hp = appear(startOf(pi, total));
        return (
          <React.Fragment key={pi}>
            <Card x={p.x} y={top} w={panelW} h={h} fill={C.white} border={p.a} opacity={hp} tiltY={p.tilt} active={activeSide === pi} shadow />
            <div style={{position: 'absolute', left: p.x, top, width: panelW, height: 92, background: p.a, borderRadius: '21px 21px 0 0', opacity: hp, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 24px'}}>
              <Text size={fitSize(p.s.heading, 40, 26, 24)} weight={800} color={C.white} align="center">{p.s.heading}</Text>
            </div>
            {p.s.items.map((it, i) => {
              const ip = appear(itemStart[pi][i]);
              const isLatest = frame >= itemStart[pi][i] && (i === p.s.items.length - 1 || frame < (itemStart[pi][i + 1] ?? Infinity));
              return (
                <div key={i} style={{position: 'absolute', left: p.x + 28, top: top + 114 + i * rowH + (1 - ip) * 18, width: panelW - 56, height: rowH - 10, opacity: ip, background: isLatest ? p.soft : 'transparent', borderRadius: 14, padding: '0 14px', display: 'flex', alignItems: 'center', gap: 16}}>
                  <Dot n={i + 1} size={42} fill={p.a} />
                  <Text size={fitSize(it, 31, 20, 40)} weight={600}>{it}</Text>
                </div>
              );
            })}
          </React.Fragment>
        );
      })}
      <div style={{position: 'absolute', left: 960 - 44, top: top + h / 2 - 44, width: 88, height: 88, borderRadius: 44, background: C.ink, color: C.white, opacity: vs, transform: `scale(${0.6 + 0.4 * vs})`, boxShadow: '0 10px 24px rgba(27,31,59,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 34}}>VS</div>
      {/* Contextual visual showcase inset when beats evolve */}
      {currentBeatAction ? (
        <div style={{position: 'absolute', left: 825, top: 615, width: 270, height: 185, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: appear(10)}}>
          <SceneIllustration3D hint={`${scene.title} ${L.heading} ${R.heading} ${currentBeatAction}`} frame={frame} fps={fps} size={200} />
        </div>
      ) : null}
    </>
  );
};

export const MisconceptionFix: React.FC = () => {
  const {params, beat, appear, frame, fps, currentBeatAction, scene} = useScene();
  const wrong = str(params.wrong), why = str(params.why_tempting), right = str(params.right);
  const s0 = beat(0), s1 = beat(1), s2 = beat(2), s3 = beat(3);
  const wp = appear(s0), yp = appear(s1), xp = appear(s2, 14), rp = appear(s3);
  const strike = tween(frame, s2, 18, 0, 1, ease.outCubic);
  return (
    <>
      <Layer>
        <Cross x={150} y={245} s={60} p={xp} />
        <Tick x={1126} y={245} s={60} p={rp} />
        <Arrow x1={880} y1={415} x2={1040} y2={415} p={appear(s3 - 10, Math.round(fps * 0.4))} color={C.green} width={9} head={26} />
      </Layer>
      <Card x={96} y={285 + (1 - wp) * 24} w={780} h={280} opacity={wp} tiltY={3} fill={C.redSoft} border={C.red} style={{display: 'flex', flexDirection: 'column', gap: 12, justifyContent: 'center', paddingLeft: 56}}>
        <Text size={23} weight={800} color={C.red}>MYTH / COMMON IDEA</Text>
        <div style={{position: 'relative'}}>
          <Text size={fitSize(wrong, 36, 24, 70)} weight={700}>{wrong}</Text>
          <div style={{position: 'absolute', left: 0, top: '48%', height: 6, width: `${strike * 100}%`, background: C.red, borderRadius: 3}} />
        </div>
      </Card>
      <Card x={96} y={595 + (1 - yp) * 18} w={780} h={175} opacity={yp} tiltY={2} fill={C.amberSoft} border={C.amber} style={{display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6}}>
        <Text size={21} weight={800} color="#8A5A00">WHY IT FEELS TEMPTING</Text>
        <Text size={fitSize(why, 27, 20, 90)} weight={600}>{why}</Text>
      </Card>
      <Card x={1044 + (1 - rp) * 30} y={285} w={780} h={280} opacity={rp} tiltY={-3} active={rp > 0.7} fill={C.greenSoft} border={C.green} style={{display: 'flex', flexDirection: 'column', gap: 12, justifyContent: 'center', paddingLeft: 56}}>
        <Text size={23} weight={800} color={C.green}>SCIENTIFIC TRUTH</Text>
        <Text size={fitSize(right, 38, 24, 70)} weight={800}>{right}</Text>
      </Card>
      <Card x={1044} y={595} w={780} h={175} opacity={appear(8)} fill="rgba(255,255,255,0.9)" border={C.indigoSoft} style={{display: 'flex', alignItems: 'center', gap: 24, padding: '10px 26px'}}>
        <SceneIllustration3D hint={`${scene.title} ${right} ${currentBeatAction}`} frame={frame} fps={fps} size={145} primary={C.green} secondary={C.indigo} />
        <div style={{flex: 1}}>
          <Text size={19} weight={800} color={C.indigo}>WHAT IS HAPPENING</Text>
          <Text size={fitSize(currentBeatAction || right, 24, 18, 56)} weight={600} color={C.inkSoft}>{currentBeatAction || right}</Text>
        </div>
      </Card>
    </>
  );
};

export const WhiteboardSort: React.FC = () => {
  const {params, startOf, appear, frame, fps} = useScene();
  const question = str(params.question);
  const keep = list(params.keep).slice(0, 5), ignore = list(params.ignore).slice(0, 5);
  const order: {t: string; keep: boolean}[] = [];
  for (let i = 0; i < Math.max(keep.length, ignore.length); i++) {
    if (keep[i]) order.push({t: keep[i], keep: true});
    if (ignore[i]) order.push({t: ignore[i], keep: false});
  }
  const n = order.length;
  const qp = appear(4);
  const slot = {keep: 0, ignore: 0};
  return (
    <>
      <Card x={360} y={195 + (1 - qp) * -16} w={1200} h={96} opacity={qp} fill={C.indigoSoft} border={C.indigo} style={{display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
        <Text size={fitSize(question, 35, 24, 58)} weight={800} align="center">{question}</Text>
      </Card>
      {[{x: 96, label: 'Keep (Matters)', col: C.green, soft: C.greenSoft, tilt: 2.5}, {x: 1064, label: 'Set Aside (Ignore)', col: C.red, soft: C.redSoft, tilt: -2.5}].map((b) => (
        <Card key={b.label} x={b.x} y={315} w={760} h={475} fill={b.soft} border={b.col} opacity={qp} tiltY={b.tilt}>
          <Text size={28} weight={800} color={b.col}>{b.label}</Text>
        </Card>
      ))}
      {order.map((o, i) => {
        const s = startOf(i, n);
        const fly = tween(frame, s + Math.round(fps * 0.5), Math.round(fps * 0.6), 0, 1, ease.inOutCubic);
        const appearP = appear(s, 10);
        const k = o.keep ? slot.keep++ : slot.ignore++;
        const tx = (o.keep ? 96 : 1064) + 36, ty = 376 + k * 78;
        const sx = 960 - 230, sy = 520;
        const x = sx + (tx - sx) * fly, y = sy + (ty - sy) * fly;
        return (
          <Card key={i} x={x} y={y} w={688} h={66} opacity={appearP} fill={C.white} border={o.keep ? C.green : C.red} shadow={fly < 1}
            style={{display: 'flex', alignItems: 'center', gap: 12, padding: '6px 18px'}}>
            <Text size={fitSize(o.t, 28, 20, 36)} weight={700} style={{textDecoration: !o.keep && fly > 0.9 ? 'line-through' : 'none', opacity: !o.keep && fly > 0.9 ? 0.6 : 1}}>{o.t}</Text>
          </Card>
        );
      })}
    </>
  );
};

export const ModelSimplification: React.FC = () => {
  const {params, startOf, appear, frame, fps, currentBeatAction} = useScene();
  const thing = str(params.real_thing);
  const removed = list(params.details_removed).slice(0, 5), kept = list(params.details_kept).slice(0, 5);
  const all: {t: string; keep: boolean}[] = [];
  for (let i = 0; i < Math.max(kept.length, removed.length); i++) {
    if (removed[i]) all.push({t: removed[i], keep: false});
    if (kept[i]) all.push({t: kept[i], keep: true});
  }
  const n = all.length;
  const tp = appear(4);
  const mapP = appear(startOf(Math.min(n - 1, 1), n) - 4);
  const chipH = Math.max(46, Math.min(72, Math.floor(420 / Math.max(1, n)) - 10));
  const top = 365;
  let keptSlot = 0;
  return (
    <>
      <Layer>
        <Arrow x1={888} y1={545} x2={1036} y2={545} p={mapP} color={C.teal} width={10} head={28} />
      </Layer>
      <Card x={96} y={205 + (1 - tp) * -14} w={780} h={135} opacity={tp} tiltY={2.5} fill="rgba(255,255,255,0.95)" border={C.indigo} style={{display: 'flex', alignItems: 'center', gap: 18}}>
        <SceneIllustration3D hint={`${thing} ${currentBeatAction}`} frame={frame} fps={fps} size={130} primary={C.indigo} secondary={C.red} />
        <div>
          <Text size={20} weight={800} color={C.indigo}>COMPLEX REALITY</Text>
          <Text size={fitSize(thing, 34, 22, 26)} weight={800} color={C.ink}>{thing}</Text>
        </div>
      </Card>
      <Card x={1044} y={205 + (1 - mapP) * -14} w={780} h={135} opacity={mapP} tiltY={-2.5} fill="rgba(214,239,223,0.97)" border={C.green} style={{display: 'flex', alignItems: 'center', gap: 22}}>
        <Cube3D size={84} color={C.green} frame={frame} wireframe />
        <div>
          <Text size={20} weight={800} color={C.green}>SIMPLIFIED 3D MODEL</Text>
          <Text size={31} weight={800} color={C.ink}>Only essential variables kept</Text>
        </div>
      </Card>
      {all.map((d, i) => {
        const s = startOf(i, n);
        const p = appear(s, 12);
        const decide = s + Math.round(fps * 0.9);
        const move = d.keep ? tween(frame, decide, Math.round(fps * 0.7), 0, 1, ease.inOutCubic) : 0;
        const slot = d.keep ? keptSlot++ : 0;
        const y0 = top + i * (chipH + 10);
        const y = d.keep ? y0 + (top + slot * (chipH + 10) - y0) * move : y0;
        const x = 96 + (1044 - 96) * move;
        const faded = !d.keep && frame > decide ? 1 - tween(frame, decide + 6, Math.round(fps * 0.5), 0, 1, ease.linear) * 0.65 : 1;
        return (
          <Card
            key={i}
            x={x}
            y={y}
            w={780}
            h={chipH}
            opacity={p * faded}
            scale={!d.keep && frame > decide ? 0.95 : move > 0.9 ? 1.02 : 1}
            fill={d.keep && move > 0.9 ? '#F2FBF5' : C.white}
            border={d.keep ? (move > 0.9 ? C.green : C.grey) : frame > decide ? C.red : C.grey}
            shadow={move > 0.2}
            style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 22px'}}
          >
            <Text size={fitSize(d.t, 28, 19, 44)} weight={700} style={{textDecoration: !d.keep && frame > decide ? 'line-through' : 'none'}}>{d.t}</Text>
            {frame > decide ? (
              <Text size={18} weight={800} color={d.keep ? C.green : C.red}>{d.keep ? 'KEEP' : 'IGNORE'}</Text>
            ) : null}
          </Card>
        );
      })}
    </>
  );
};
