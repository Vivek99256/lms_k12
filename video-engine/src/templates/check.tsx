// Closing & active-check scenes: knowledge_check, graph_trend, recap.
import React from 'react';
import {C, accent} from '../lib/theme';
import {ease, tween} from '../lib/anim';
import {fitSize, list, str, useScene} from '../components/scene';
import {Card, Dot, Layer, Text, Tick} from '../components/ui';
import {SceneIllustration3D} from '../components/Visuals3D';
import {revealFrame} from '../lib/beat-items';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

export const KnowledgeCheck: React.FC = () => {
  const {params, scene, startOf, appear, frame, fps, dur, sentence} = useScene();
  const question = str(params.question);
  const why = str(params.explanation).trim();
  const options = list(params.options).slice(0, 5);
  const answer = Math.max(0, Math.min(options.length - 1, Number(params.answer_index ?? 0) || 0));
  const n = options.length;
  const qp = appear(4);
  const lastIn = (startOf(n - 1, n + 1) ?? 0) + fps;
  // A plan that marks the answer sentence (beat `reveal`) shows the answer there, after at least 1.5 s of thinking time; otherwise the previous timing.
  const reveal = revealFrame(scene.beats, lastIn + Math.round(fps * 1.5)) ?? Math.max(lastIn + Math.round(fps * 1.2), Math.round(dur * 0.72));
  const rp = tween(frame, reveal, 14, 0, 1, ease.outCubic);
  const think = tween(frame, lastIn, Math.max(1, reveal - lastIn), 0, 1, ease.linear);
  // The explanation appears when the narration starts explaining: the sentence after the answer sentence (or 1.5 s after the answer when there is none).
  const revealBeat = scene.beats.find((b) => b.reveal === true);
  const answerSentence = revealBeat ? scene.sentences.reduce((acc, s, i) => (s.startFrame <= revealBeat.frame + 2 ? i : acc), -1) : -1;
  const whyAt = revealBeat && answerSentence >= 0 && answerSentence + 1 < scene.sentences.length ? sentence(answerSentence + 1) : reveal + Math.round(fps * 1.5);
  const wp = tween(frame, whyAt, 14, 0, 1, ease.outCubic);
  // With an explanation, the options are shorter so the card ends at least 60 px above the captions (which start near y 900).
  const h = why ? Math.min(92, Math.floor(360 / Math.max(1, n)) - 12) : Math.min(100, Math.floor(440 / Math.max(1, n)) - 12);
  const whyY = 365 + n * (h + 12) + 8;
  return (
    <>
      <Card x={196} y={205 + (1 - qp) * -16} w={1528} h={140} opacity={qp} fill={C.indigoSoft} border={C.indigo} style={{display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
        <Text size={fitSize(question, 40, 26, 80)} weight={800} align="center">{question}</Text>
      </Card>
      {options.map((o, i) => {
        const p = appear(startOf(i, n + 1));
        const right = i === answer;
        const dim = rp > 0 && !right ? 0.35 : 1;
        return (
          <Card
            key={i}
            x={196 + (1 - p) * -30}
            y={365 + i * (h + 12)}
            w={1528}
            h={h}
            opacity={p * dim}
            active={rp > 0 && right}
            fill={rp > 0 && right ? C.greenSoft : C.white}
            border={rp > 0 && right ? C.green : accent(i).solid}
            style={{display: 'flex', alignItems: 'center', gap: 22, padding: '6px 28px'}}
          >
            <Dot n={LETTERS[i]} size={56} fill={rp > 0 && right ? C.green : accent(i).solid} />
            <Text size={fitSize(o, 34, 22, 70)} weight={700}>{o}</Text>
          </Card>
        );
      })}
      {why && wp > 0 ? (
        <Card x={196} y={whyY + (1 - wp) * 14} w={1528} h={84} opacity={wp} fill={C.greenSoft} border={C.green} style={{display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '6px 28px'}}>
          <Text size={fitSize(why, 30, 20, 95)} weight={700} align="center">{why}</Text>
        </Card>
      ) : null}
      <Layer>
        {rp > 0 ? <Tick x={1660} y={365 + answer * (h + 12) + h / 2} s={68} p={rp} /> : null}
        {think > 0 && think < 1 ? (
          <g transform="translate(120 560)">
            <circle r={34} fill="none" stroke="rgba(27,31,59,0.12)" strokeWidth={9} />
            <circle r={34} fill="none" stroke={C.amber} strokeWidth={9} strokeLinecap="round" strokeDasharray={2 * Math.PI * 34} strokeDashoffset={2 * Math.PI * 34 * think} transform="rotate(-90)" />
          </g>
        ) : null}
      </Layer>
    </>
  );
};

type CurveFn = (t: number) => number;
const curveFor = (shape: string): CurveFn => {
  const s = shape.toLowerCase();
  if (/fall|decreas|drop|down|decay/.test(s)) return (t) => 1 - t * t;
  if (/peak|hump|rise and fall|maxim|bell/.test(s)) return (t) => Math.sin(Math.PI * t);
  if (/plateau|level|saturat|flatten|limit/.test(s)) return (t) => 1 - Math.pow(1 - t, 3);
  if (/exponent|accelerat|steep|grow fast/.test(s)) return (t) => t * t * t;
  if (/linear|straight|steady|constant rate|proportion/.test(s)) return (t) => t;
  if (/oscillat|wave|cycle|periodic/.test(s)) return (t) => 0.5 + 0.5 * Math.sin(2 * Math.PI * t);
  return (t) => t * t * (3 - 2 * t);
};

export const GraphTrend: React.FC = () => {
  const {params, startOf, appear, frame, fps, scene, currentBeatAction} = useScene();
  const xl = str(params.x_label), yl = str(params.y_label), shape = str(params.shape);
  const fn = curveFor(shape);
  const gx = 360, gy = 215, gw = 1120, gh = 490;
  const draw = tween(frame, startOf(1, 3), Math.round(fps * 3), 0, 1, ease.inOutCubic);
  const axes = appear(6);
  const pts = Array.from({length: 61}, (_, i) => {
    const t = i / 60;
    return {x: gx + gw * t, y: gy + gh - gh * 0.9 * fn(t) - 20, t};
  });
  const shown = pts.filter((p) => p.t <= draw);
  const d = shown.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ');
  const head = shown[shown.length - 1];
  const area = shown.length > 1 ? `${d} L ${head.x} ${gy + gh} L ${gx} ${gy + gh} Z` : '';
  return (
    <>
      <Layer>
        <g opacity={axes}>
          <line x1={gx} y1={gy} x2={gx} y2={gy + gh} stroke={C.ink} strokeWidth={6} strokeLinecap="round" />
          <line x1={gx} y1={gy + gh} x2={gx + gw + 30} y2={gy + gh} stroke={C.ink} strokeWidth={6} strokeLinecap="round" />
          {[1, 2, 3, 4].map((i) => <line key={i} x1={gx} y1={gy + (gh * i) / 5} x2={gx + gw} y2={gy + (gh * i) / 5} stroke="rgba(27,31,59,0.08)" strokeWidth={2} />)}
        </g>
        {area ? <path d={area} fill="rgba(59,76,202,0.14)" /> : null}
        <path d={d} fill="none" stroke={C.indigo} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
        {head ? <circle cx={head.x} cy={head.y} r={15} fill={C.amber} stroke={C.ink} strokeWidth={3} /> : null}
      </Layer>
      <div style={{position: 'absolute', left: gx, top: gy + gh + 22, width: gw, textAlign: 'center', opacity: axes}}>
        <Text size={fitSize(xl, 32, 22, 30)} weight={700} align="center">{xl}</Text>
      </div>
      <div style={{position: 'absolute', left: 96, top: gy + gh / 2 - 30, width: 245, textAlign: 'right', opacity: axes}}>
        <Text size={fitSize(yl, 32, 22, 14)} weight={700} align="right">{yl}</Text>
      </div>
      <div style={{position: 'absolute', right: 96, top: 240, opacity: appear(10)}}>
        <SceneIllustration3D hint={`${scene.title} ${shape} ${currentBeatAction}`} frame={frame} fps={fps} size={220} />
      </div>
    </>
  );
};

export const Recap: React.FC = () => {
  const {params, scene, startOf, appear, activeSentence} = useScene();
  const points = list(params.points).slice(0, 8);
  const n = points.length;
  const cols = n > 4 ? 2 : 1;
  const rows = Math.ceil(n / cols);
  const w = cols === 2 ? 840 : 1400;
  const h = Math.min(115, Math.floor(590 / Math.max(1, rows)) - 12);
  const focusIdx = Math.min(n - 1, Math.floor((activeSentence / Math.max(1, scene.sentences.length)) * n));
  return (
    <>
      {points.map((pt, i) => {
        const p = appear(startOf(i, n));
        const col = cols === 2 ? Math.floor(i / rows) : 0;
        const row = cols === 2 ? i % rows : i;
        const a = accent(i);
        const on = i === focusIdx;
        return (
          <Card
            key={i}
            x={(cols === 2 ? 96 + col * 888 : 260) + (1 - p) * -30}
            y={215 + row * (h + 14)}
            w={w}
            h={h}
            opacity={p}
            active={on}
            fill={on ? a.solid : a.soft}
            border={a.solid}
            style={{display: 'flex', alignItems: 'center', gap: 20, padding: '6px 24px'}}
          >
            <svg width={48} height={48} viewBox="-30 -30 60 60"><Tick x={0} y={0} s={50} p={Math.min(1, p * 1.4)} color={on ? C.white : a.solid} /></svg>
            <Text size={fitSize(pt, 31, 21, 60)} weight={700} color={on ? C.white : C.ink}>{pt}</Text>
          </Card>
        );
      })}
    </>
  );
};
