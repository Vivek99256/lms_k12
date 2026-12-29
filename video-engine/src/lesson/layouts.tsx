// Layouts of an offline lesson video. Each is a different way to show one kind of teaching moment; all read the scene's own timing.
import React from 'react';
import {Img, staticFile} from 'remotion';
import {list, str, useScene} from '../components/scene';
import {Marked, Reveal, Spoken, T, fit, useAt, usePop, useSpan, useTheme} from './kit';

type Obj = Record<string, unknown>;
const objects = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);

const Area: React.FC<{children: React.ReactNode; top?: number; style?: React.CSSProperties}> = ({children, top = 170, style}) => (
  <div style={{position: 'absolute', left: 130, right: 130, top, bottom: 90, display: 'flex', flexDirection: 'column', justifyContent: 'center', ...style}}>{children}</div>
);

/** SVG layer on the frame's own coordinates. */
const Svg: React.FC<{children: React.ReactNode}> = ({children}) => (
  <svg width={1920} height={1080} style={{position: 'absolute', left: 0, top: 0, overflow: 'visible'}}>{children}</svg>
);

export const LesTitle: React.FC = () => {
  const {params, appear} = useScene();
  const t = useTheme();
  const title = str(params.title);
  const pop = usePop();
  const {frame} = useScene();
  return (
    <Area top={90}>
      <svg width={420} height={420} viewBox="-210 -210 420 420" style={{position: 'absolute', right: 0, top: 240, transform: `scale(${pop(10)})`}}>
        {[0, 60, 120].map((a, i) => {
          const u = frame / 16 + (i * 2 * Math.PI) / 3;
          return (
            <g key={a} transform={`rotate(${a + frame * 0.25})`}>
              <ellipse rx={185} ry={68} fill="none" stroke={t.accents[i]} strokeWidth={7} opacity={0.55} />
              <circle cx={185 * Math.cos(u)} cy={68 * Math.sin(u)} r={17} fill={t.accents[i]} />
            </g>
          );
        })}
        <circle r={34 + 4 * Math.sin(frame / 8)} fill={t.accents[0]} />
      </svg>
      <T heading size={fit(title, 112, 64, 24)} weight={800} style={{maxWidth: 1250}}>
        {title.split(' ').map((word, i) => <span key={i} style={{display: 'inline-block', marginRight: '0.26em', opacity: Math.min(1, pop(3 + i * 4)), transform: `translateY(${(1 - pop(3 + i * 4)) * -70}px)`}}>{word}</span>)}
      </T>
      <div style={{height: 12, width: 420 * appear(14, 22), background: t.accents[2], borderRadius: 8, margin: '34px 0'}} />
      <Reveal at={26}><T size={40} color={t.soft}>{str(params.sub)}</T></Reveal>
    </Area>
  );
};

export const LesQuestion: React.FC = () => {
  const {params} = useScene();
  const t = useTheme();
  const at = useAt();
  const q = str(params.question);
  return (
    <>
      <Reveal at={2} style={{position: 'absolute', right: 110, top: 40}} dy={60}>
        <T heading size={620} weight={800} color={t.accents[0]} style={{opacity: 0.14, lineHeight: 1}}>?</T>
      </Reveal>
      <Area>
        <Reveal at={at(0, 2)}><T heading size={fit(q, 88, 52, 70)} weight={800} style={{maxWidth: 1420}}>{q}</T></Reveal>
        <Reveal at={at(1, 2)} style={{marginTop: 56}}><T size={40} color={t.accents[1]} weight={700}>{str(params.hint)}</T></Reveal>
      </Area>
    </>
  );
};

/** Pictures at the side of a scene that keeps its own layout, one above another, arriving in turn. */
export const Aside: React.FC<{pictures: unknown}> = ({pictures}) => {
  const all = objects(pictures);
  const height = (800 - 24 * (all.length - 1)) / Math.max(1, all.length);
  return (
    <>
      {all.map((one, i) => (
        <Reveal key={str(one.picture)} at={i * 18} style={{position: 'absolute', left: 1440, top: 170 + i * (height + 24), width: 420, height}}>
          <Picture src={str(one.picture)} credit={str(one.credit)} style={{position: 'absolute', inset: 0}} />
        </Reveal>
      ))}
    </>
  );
};

const Picture: React.FC<{src: string; credit: string; style: React.CSSProperties}> = ({src, credit, style}) => {
  const t = useTheme();
  const {frame, scene, appear} = useScene();
  const zoom = 1 + 0.12 * Math.min(1, frame / scene.durationInFrames);
  const pop = usePop();
  return (
    <div style={{position: 'absolute', opacity: appear(0, 16), transform: `scale(${0.82 + 0.18 * pop(3)}) rotate(${(1 - pop(3)) * -5 + 0.8 * Math.sin(frame / 45)}deg)`, ...style}}>
      {/* The picture keeps its own shape: no white bars beside a narrow or wide one. */}
      <div style={{width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
        <div style={{maxWidth: '100%', maxHeight: '100%', height: '100%', overflow: 'hidden', borderRadius: 26, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
          <Img src={staticFile(src)} style={{maxWidth: '100%', maxHeight: '100%', height: '100%', objectFit: 'contain', borderRadius: 26, transform: `scale(${zoom})`}} />
        </div>
      </div>
      {credit ? <T size={22} color={t.soft} align="center" style={{marginTop: 10}}>{credit}</T> : null}
    </div>
  );
};

export const LesPictureSide: React.FC = () => {
  const {params} = useScene();
  const t = useTheme();
  const at = useAt();
  const right = str(params.side) === 'right';
  const points = list(params.points);
  const size = fit(points.join(''), 48, 34, 230);
  const span = useSpan();
  const pop = usePop();
  return (
    <>
      <Picture src={str(params.picture)} credit={str(params.credit)} style={{left: right ? 1100 : 110, top: 180, width: 710, height: 760}} />
      <div style={{position: 'absolute', left: right ? 130 : 900, width: 890, top: 180, height: 760, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 46}}>
        {points.map((point, i) => (
          <Reveal key={point} at={at(i, points.length)} dx={right ? -40 : 40} dy={0} style={{display: 'flex', gap: 26}}>
            <div style={{width: 18, height: 18, borderRadius: 18, marginTop: size * 0.55, flex: 'none', background: t.accents[i % 3], transform: `scale(${pop(at(i, points.length))})`}} />
            <T size={size}><Spoken text={point} span={span(i, points.length)} /></T>
          </Reveal>
        ))}
      </div>
    </>
  );
};

export const LesPictureFull: React.FC = () => {
  const {params} = useScene();
  const t = useTheme();
  const at = useAt();
  return (
    <>
      <Picture src={str(params.picture)} credit={str(params.credit)} style={{left: 110, top: 150, width: 1700, height: 660}} />
      <Reveal at={at(0, 1)} style={{position: 'absolute', left: 130, right: 130, top: 872}}>
        <T size={fit(str(params.line), 52, 36, 80)} weight={700} align="center"><Marked text={str(params.line)} mark={str(params.mark)} at={at(0, 1) + 20} /></T>
      </Reveal>
    </>
  );
};

export const LesDefinition: React.FC = () => {
  const {params} = useScene();
  const t = useTheme();
  const at = useAt();
  const term = str(params.term);
  const def = str(params.definition);
  const span = useSpan();
  const {appear} = useScene();
  return (
    <>
      <div style={{position: 'absolute', left: 110, top: 190, width: 620, height: 700, display: 'flex', alignItems: 'center'}}>
        <Reveal at={2} dx={-50} dy={0}><T heading size={fit(term, 96, 56, 14)} weight={800} color={t.accents[0]}>{term}</T></Reveal>
      </div>
      <div style={{position: 'absolute', left: 780, top: 260, width: 6, height: 560 * appear(8, 30), background: t.accents[0], borderRadius: 6}} />
      <div style={{position: 'absolute', left: 860, top: 190, width: 940, height: 700, display: 'flex', alignItems: 'center'}}>
        <Reveal at={at(0, 1)}><T size={fit(def, 62, 38, 110)}><Spoken text={def} mark={str(params.mark)} span={span(0, 1)} /></T></Reveal>
      </div>
    </>
  );
};

export const LesStatement: React.FC = () => {
  const {params} = useScene();
  const t = useTheme();
  const at = useAt();
  const text = str(params.text);
  const span = useSpan();
  return (
    <Area style={{alignItems: 'center'}}>
      <Reveal at={at(0, 1)}>
        <T heading size={fit(text, 82, 46, 90)} weight={800} align="center" style={{maxWidth: 1500}}><Spoken text={text} mark={str(params.mark)} span={span(0, 1)} /></T>
      </Reveal>
    </Area>
  );
};

/** Stages joined by arrows that are drawn as each one is reached. */
export const LesSteps: React.FC = () => {
  const {params, appear} = useScene();
  const t = useTheme();
  const at = useAt();
  const steps = list(params.steps);
  const w = 1680 / steps.length;
  return (
    <>
      <Svg>
        {steps.slice(1).map((_, i) => {
          const x = 120 + w * i + w / 2 + 70;
          const p = appear(at(i + 1, steps.length) - 10, 14);
          return <line key={i} x1={x} y1={420} x2={x + (w - 140) * p} y2={420} stroke={t.line} strokeWidth={10} strokeLinecap="round" />;
        })}
      </Svg>
      {steps.map((step, i) => (
        <Reveal key={step} at={at(i, steps.length)} style={{position: 'absolute', left: 120 + w * i, top: 355, width: w, textAlign: 'center'}}>
          <div style={{width: 130, height: 130, borderRadius: 130, margin: '0 auto', background: t.accents[i % 3], display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
            <T heading size={60} weight={800} color={t.bg}>{i + 1}</T>
          </div>
          <T size={fit(step, 40, 28, 40)} align="center" style={{padding: '34px 22px 0'}}>{step}</T>
        </Reveal>
      ))}
    </>
  );
};

/** A working, line under line, with the reason beside each. */
export const LesEquation: React.FC = () => {
  const {params} = useScene();
  const t = useTheme();
  const at = useAt();
  const lines = objects(params.lines);
  return (
    <Area style={{gap: 44}}>
      {lines.map((line, i) => (
        <Reveal key={i} at={at(i, lines.length)} dx={-30} dy={0} style={{display: 'flex', alignItems: 'baseline'}}>
          <T heading size={i === lines.length - 1 ? 92 : 76} weight={800} color={i === lines.length - 1 ? t.accents[2] : t.ink} style={{width: 880, fontVariantNumeric: 'tabular-nums'}}>{str(line.eq)}</T>
          <T size={38} color={t.soft} style={{flex: 1, borderLeft: `6px solid ${t.accents[i % 3]}`, paddingLeft: 30}}>{str(line.note)}</T>
        </Reveal>
      ))}
    </Area>
  );
};

export const LesNumberline: React.FC = () => {
  const {params, appear} = useScene();
  const t = useTheme();
  const at = useAt();
  const from = Number(params.from), to = Number(params.to);
  const jumps = objects(params.jumps);
  const x = (v: number) => 180 + ((v - from) / (to - from)) * 1560;
  return (
    <>
      <Svg>
        <line x1={140} y1={620} x2={140 + 1640 * appear(0, 20)} y2={620} stroke={t.ink} strokeWidth={6} />
        {Array.from({length: to - from + 1}, (_, i) => from + i).map((v) => (
          <g key={v}>
            <line x1={x(v)} y1={600} x2={x(v)} y2={640} stroke={t.ink} strokeWidth={5} />
            <text x={x(v)} y={700} textAnchor="middle" fill={t.soft} fontSize={40} fontFamily={t.body}>{v}</text>
          </g>
        ))}
        {jumps.map((j, i) => {
          const a = x(Number(j.from)), b = x(Number(j.to));
          const p = appear(at(i, jumps.length), 26);
          const color = t.accents[i % 3];
          return (
            <g key={i} opacity={p > 0 ? 1 : 0}>
              <path d={`M ${a} 600 Q ${(a + b) / 2} 290 ${b} 600`} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} />
              <text x={(a + b) / 2} y={410} textAnchor="middle" fill={color} fontSize={54} fontWeight={800} fontFamily={t.body} opacity={p}>{str(j.label)}</text>
              <circle cx={b} cy={620} r={16 * appear(at(i, jumps.length) + 22, 10)} fill={color} />
            </g>
          );
        })}
      </Svg>
      <Reveal at={at(jumps.length - 1, jumps.length) + 30} style={{position: 'absolute', left: 130, right: 130, top: 800}}>
        <T size={66} weight={800} align="center">{str(params.note)}</T>
      </Reveal>
    </>
  );
};

export const LesTimeline: React.FC = () => {
  const {params, appear} = useScene();
  const t = useTheme();
  const at = useAt();
  const events = objects(params.events);
  const w = 1680 / events.length;
  return (
    <>
      <Svg><line x1={120} y1={540} x2={120 + 1680 * appear(0, 40)} y2={540} stroke={t.line} strokeWidth={10} strokeLinecap="round" /></Svg>
      {events.map((e, i) => {
        const up = i % 2 === 0;
        const color = t.accents[i % 3];
        return (
          <Reveal key={i} at={at(i, events.length)} dy={up ? 30 : -30}>
            <div style={{position: 'absolute', left: 120 + w * i + w / 2 - 22, top: 518, width: 44, height: 44, borderRadius: 44, background: color, border: `8px solid ${t.bg}`, boxSizing: 'border-box'}} />
            <div style={{position: 'absolute', left: 120 + w * i + 12, width: w - 24, ...(up ? {top: 250, height: 236, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end'} : {top: 600})}}>
              <T heading size={52} weight={800} color={color} align="center">{str(e.when)}</T>
              <T size={fit(str(e.what), 36, 28, 44)} align="center">{str(e.what)}</T>
            </div>
          </Reveal>
        );
      })}
    </>
  );
};

export const LesCompare: React.FC = () => {
  const {params, appear} = useScene();
  const t = useTheme();
  const at = useAt();
  const sides = [params.left as Obj, params.right as Obj];
  const rows = Math.max(...sides.map((s) => list(s?.items).length));
  return (
    <>
      {sides.map((side, k) => (
        <div key={k} style={{position: 'absolute', left: k === 0 ? 110 : 990, width: 820, top: 180, height: 730}}>
          <div style={{position: 'absolute', inset: 0, borderRadius: 36, background: t.accents[k], opacity: 0.08 * appear(k * 8, 16)}} />
          <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: 14, borderRadius: 14, background: t.accents[k], transform: `scaleX(${appear(k * 8, 20)})`}} />
          <div style={{position: 'absolute', inset: '50px 40px 30px', display: 'flex', flexDirection: 'column'}}>
            <Reveal at={k * 8}><T heading size={fit(str(side?.head), 66, 46, 20)} weight={800} color={t.accents[k]} align="center">{str(side?.head)}</T></Reveal>
            <div style={{flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 64}}>
              {list(side?.items).map((item, i) => (
                <Reveal key={item} at={at(k * rows + i, 2 * rows) + k * 10}>
                  <T size={fit(item, 58, 40, 40)} weight={700} align="center">{item}</T>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      ))}
    </>
  );
};

/** The mistaken idea is stated, struck through line by line, then replaced by what is true. */
export const LesMyth: React.FC = () => {
  const {params, appear} = useScene();
  const t = useTheme();
  const at = useAt();
  const wrong = str(params.wrong);
  const truth = at(1, 2);
  const struck = appear(truth - 12, 18);
  const {frame} = useScene();
  const shake = frame >= truth - 12 && frame < truth + 10 ? 14 * Math.sin(frame * 1.9) * (1 - (frame - truth + 12) / 22) : 0;
  const span = useSpan();
  return (
    <Area style={{alignItems: 'center', gap: 70}}>
      <Reveal at={at(0, 2)} style={{display: 'flex', gap: 34, alignItems: 'center', marginLeft: shake}}>
        <svg width={80} height={80} viewBox="0 0 80 80" style={{flex: 'none'}}><path d="M18 18 L62 62 M62 18 L18 62" fill="none" stroke={t.bad} strokeWidth={12} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - struck} /></svg>
        <T size={fit(wrong, 56, 36, 80)} align="center" color={struck > 0.5 ? t.soft : t.ink} style={{maxWidth: 1450}}>
          <span style={{backgroundImage: `linear-gradient(${t.bad}, ${t.bad})`, backgroundRepeat: 'no-repeat', backgroundPosition: '0 55%', backgroundSize: `${struck * 100}% 6px`, boxDecorationBreak: 'clone'}}>{wrong}</span>
        </T>
      </Reveal>
      <Reveal at={truth} style={{display: 'flex', gap: 34, alignItems: 'flex-start', maxWidth: 1550}}>
        <svg width={80} height={80} viewBox="0 0 80 80" style={{flex: 'none'}}><path d="M10 42 L32 64 L72 16" fill="none" stroke={t.good} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - appear(truth, 18)} /></svg>
        <T heading size={fit(str(params.right), 64, 40, 80)} weight={800}><Spoken text={str(params.right)} span={span(1, 2)} /></T>
      </Reveal>
    </Area>
  );
};

export const LesQuiz: React.FC = () => {
  const {params, appear, scene} = useScene();
  const t = useTheme();
  const options = list(params.options);
  const at = useAt();
  const timed = Array.isArray(params._at);
  const answer = Number(params.answer);
  const reveal = scene.beats.find((b) => b.reveal)?.frame ?? Math.round(scene.durationInFrames * 0.75);
  const p = appear(reveal, 14);
  const pop = usePop();
  const {frame} = useScene();
  const questionEnds = timed ? at(0, options.length) : reveal;
  // The silent time before the answer: a bar that runs out, with the seconds left.
  const think = Array.isArray(params._think) ? (params._think as number[]) : null;
  const left = think && frame >= think[0] && frame < think[1] ? (think[1] - frame) / (think[1] - think[0]) : 0;
  return (
    <Area style={{gap: 30}}>
      <T heading size={fit(str(params.question), 58, 40, 80)} weight={800} style={{marginBottom: 24}}><Spoken text={str(params.question)} span={[10, questionEnds]} /></T>
      {options.map((option, i) => {
        const right = i === answer;
        return (
          <Reveal key={option} at={timed ? at(i, options.length) : 14 + i * 14} dx={260} dy={0} style={{display: 'flex', alignItems: 'center', gap: 30}}>
            <div style={{position: 'relative', transform: `scale(${right && p > 0 ? 1 + 0.35 * Math.max(0, Math.sin(Math.min(1, (frame - reveal) / 18) * Math.PI)) : pop(timed ? at(i, options.length) : 14 + i * 14)})`, width: 74, height: 74, borderRadius: 74, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `4px solid ${right && p > 0.5 ? t.good : t.line}`, background: right && p > 0.5 ? t.good : 'transparent'}}>
              <T size={34} weight={800} color={right && p > 0.5 ? t.bg : t.ink}>{'ABCDEF'[i]}</T>
              {right && frame >= reveal ? (
                <svg width={260} height={260} viewBox="-130 -130 260 260" style={{position: 'absolute', left: -97, top: -97, pointerEvents: 'none'}}>
                  {Array.from({length: 10}, (_, k) => {
                    const q = appear(reveal, 24);
                    const a = (k / 10) * 2 * Math.PI;
                    return <circle key={k} cx={(40 + 80 * q) * Math.cos(a)} cy={(40 + 80 * q) * Math.sin(a)} r={9 * (1 - q)} fill={t.accents[k % 3]} />;
                  })}
                </svg>
              ) : null}
            </div>
            <T size={fit(option, 42, 30, 70)} weight={right && p > 0.5 ? 800 : 600} style={{opacity: right ? 1 : 1 - 0.6 * p}}>{option}</T>
          </Reveal>
        );
      })}
      {think && left > 0 ? (
        <div style={{display: 'flex', alignItems: 'center', gap: 28}}>
          <div style={{width: 700, height: 18, borderRadius: 18, background: t.line, overflow: 'hidden'}}>
            <div style={{width: `${left * 100}%`, height: '100%', background: t.accents[0]}} />
          </div>
          <T size={38} weight={800} color={t.accents[0]}>{Math.ceil((left * (think[1] - think[0])) / 30)}</T>
        </div>
      ) : null}
    </Area>
  );
};

export const LesThink: React.FC = () => {
  const {params, frame, scene, appear} = useScene();
  const t = useTheme();
  const answer = str(params.answer);
  const reveal = scene.beats.find((beat) => beat.reveal)?.frame;
  const given = answer && reveal !== undefined ? appear(reveal, 14) : 0;
  // The ring runs down while the learner thinks: until the answer, or to the end of a scene that gives none.
  const left = Math.max(0, 1 - frame / (reveal ?? scene.durationInFrames));
  return (
    <>
      <div style={{position: 'absolute', left: 130, width: 1150 + 510 * given, top: 190, height: 720, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 56}}>
        <Reveal at={4}><T heading size={fit(str(params.question), 66, 44, 110) * (1 - 0.1 * given)} weight={800}>{str(params.question)}</T></Reveal>
        {given > 0 ? <Reveal at={reveal ?? 0} style={{borderLeft: `10px solid ${t.good}`, paddingLeft: 34}}><T size={fit(answer, 52, 36, 200)}>{answer}</T></Reveal> : null}
      </div>
      <Svg>
        <g opacity={1 - given}>
        <circle cx={1580} cy={540} r={190} fill="none" stroke={t.line} strokeWidth={24} />
        <circle cx={1580} cy={540} r={190} fill="none" stroke={t.accents[2]} strokeWidth={24} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - left} transform="rotate(-90 1580 540)" />
        <g stroke={t.ink} strokeWidth={14} strokeLinecap="round" fill="none" transform={`translate(1580 540) scale(${0.9 + 0.1 * appear(0, 20)})`}>
          <path d="M -40 70 L -40 40 C -90 0 -70 -80 0 -80 C 70 -80 90 0 40 40 L 40 70" />
          <path d="M -30 100 L 30 100" />
        </g>
        </g>
      </Svg>
    </>
  );
};

/** A situation told as a story, then the idea it shows. */
export const LesExample: React.FC = () => {
  const {params, appear} = useScene();
  const t = useTheme();
  const at = useAt();
  const scenario = str(params.scenario);
  const span = useSpan();
  const pop = usePop();
  const {frame} = useScene();
  const drawn = appear(6, 40);
  return (
    <Area style={{gap: 64, right: 420}}>
      <svg width={260} height={340} viewBox="0 0 130 170" style={{position: 'absolute', right: -300, top: 200, transform: `scale(${pop(6)}) rotate(${4 * Math.sin(frame / 22)}deg)`, overflow: 'visible'}}>
        {[-60, -30, 0, 30, 60].map((a, i) => <line key={a} x1={65} y1={-6} x2={65} y2={-24 - 6 * Math.sin(frame / 7 + i)} stroke={t.accents[2]} strokeWidth={6} strokeLinecap="round" transform={`rotate(${a} 65 62)`} opacity={appear(36 + i * 3, 10)} />)}
        <g fill="none" stroke={t.accents[1]} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round">
          <path d="M45 118 C45 98 15 92 15 60 C15 32 37 12 65 12 C93 12 115 32 115 60 C115 92 85 98 85 118 Z" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - drawn} />
          <path d="M48 134 H82 M52 150 H78 M52 70 L65 88 L78 70" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - drawn} />
        </g>
      </svg>
      <Reveal at={at(0, 2)} style={{display: 'flex', gap: 44}}>
        <div style={{width: 14, borderRadius: 10, background: t.accents[1], flex: 'none'}} />
        <T size={fit(scenario, 58, 36, 110)} style={{maxWidth: 1180}}><Spoken text={scenario} span={span(0, 2)} /></T>
      </Reveal>
      <Reveal at={at(1, 2)} style={{display: 'flex', gap: 30, alignItems: 'center'}}>
        <svg width={130} height={50}><path d={`M4 25 H ${4 + 100 * appear(at(1, 2), 16)} M 86 6 L 112 25 L 86 44`} fill="none" stroke={t.accents[2]} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" /></svg>
        <T heading size={fit(str(params.link), 52, 36, 60)} weight={800} color={t.accents[2]} style={{maxWidth: 1100}}>{str(params.link)}</T>
      </Reveal>
    </Area>
  );
};

export const LesCycle: React.FC = () => {
  const {params, appear} = useScene();
  const t = useTheme();
  const at = useAt();
  const pop = usePop();
  const steps = list(params.steps);
  const n = steps.length;
  const point = (a: number) => [960 + 590 * Math.cos(a), 560 + 290 * Math.sin(a)] as const;
  const angle = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  return (
    <>
      <Svg>
        <ellipse cx={960} cy={560} rx={590} ry={290} fill="none" stroke={t.line} strokeWidth={6} strokeDasharray="4 22" strokeLinecap="round" opacity={appear(0, 20)} />
        {steps.map((_, i) => {
          const gap = 0.5;
          const [x1, y1] = point(angle(i) + gap);
          const [x2, y2] = point(angle(i + 1) - gap);
          const drawn = appear(at(i, n) + 16, 18);
          const end = angle(i + 1) - gap;
          const turn = (Math.atan2(290 * Math.cos(end), -590 * Math.sin(end)) * 180) / Math.PI;
          return (
            <g key={i}>
              <path d={`M ${x1} ${y1} A 590 290 0 0 1 ${x2} ${y2}`} fill="none" stroke={t.accents[i % 3]} strokeWidth={16} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - drawn} />
              <path d="M -26 -28 L 22 0 L -26 28 Z" fill={t.accents[i % 3]} opacity={drawn > 0.95 ? 1 : 0} transform={`translate(${x2} ${y2}) rotate(${turn})`} />
            </g>
          );
        })}
      </Svg>
      {steps.map((step, i) => {
        const [x, y] = point(angle(i));
        return (
          <Reveal key={step} at={at(i, n)} style={{position: 'absolute', left: x - 250, top: y - 100, width: 500, height: 200}}>
            <div style={{width: '100%', height: '100%', borderRadius: 40, background: t.accents[i % 3], display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 34px', boxSizing: 'border-box', transform: `scale(${0.85 + 0.15 * pop(at(i, n))})`}}>
              <T heading size={fit(step, 54, 40, 22)} weight={800} align="center" color={t.bg}>{step}</T>
            </div>
            <div style={{position: 'absolute', left: -28, top: -28, width: 84, height: 84, borderRadius: 84, background: t.bg, border: `8px solid ${t.accents[i % 3]}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
              <T heading size={42} weight={800} color={t.accents[i % 3]}>{i + 1}</T>
            </div>
          </Reveal>
        );
      })}
    </>
  );
};

export const LesMap: React.FC = () => {
  const {params, appear} = useScene();
  const t = useTheme();
  const at = useAt();
  const around = list(params.around);
  const spots = [[380, 310], [1540, 310], [380, 820], [1540, 820], [960, 900]];
  return (
    <>
      <Svg>
        {around.map((_, i) => {
          const [x, y] = spots[i];
          const p = appear(at(i, around.length), 16);
          return <line key={i} x1={960} y1={560} x2={960 + (x - 960) * p} y2={560 + (y - 560) * p} stroke={t.accents[i % 3]} strokeWidth={8} />;
        })}
        <ellipse cx={960} cy={560} rx={290} ry={140} fill={t.surface} stroke={t.accents[0]} strokeWidth={8} />
      </Svg>
      <div style={{position: 'absolute', left: 700, width: 520, top: 440, height: 240, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
        <T heading size={fit(str(params.centre), 56, 36, 18)} weight={800} align="center">{str(params.centre)}</T>
      </div>
      {around.map((item, i) => (
        <Reveal key={item} at={at(i, around.length) + 10} style={{position: 'absolute', left: spots[i][0] - 250, top: spots[i][1] - 60, width: 500, minHeight: 120, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
          <div style={{background: t.bg, padding: '14px 26px', borderRadius: 20, border: `3px solid ${t.accents[i % 3]}`}}><T size={fit(item, 40, 28, 30)} align="center">{item}</T></div>
        </Reveal>
      ))}
    </>
  );
};

export const LesRecap: React.FC = () => {
  const {params, appear} = useScene();
  const t = useTheme();
  const at = useAt();
  const points = list(params.points);
  return (
    <Area style={{gap: 56}}>
      {points.map((point, i) => (
        <Reveal key={point} at={at(i, points.length)} style={{display: 'flex', gap: 36, alignItems: 'center'}}>
          <svg width={70} height={70} viewBox="0 0 80 80" style={{flex: 'none'}}><path d="M10 42 L32 64 L72 16" fill="none" stroke={t.accents[i % 3]} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - appear(at(i, points.length) + 6, 16)} /></svg>
          <T size={fit(point, 54, 36, 60)} weight={700}>{point}</T>
        </Reveal>
      ))}
    </Area>
  );
};

export const LesWord: React.FC = () => {
  const {params} = useScene();
  const t = useTheme();
  const at = useAt();
  return (
    <Area style={{alignItems: 'center', gap: 44}}>
      <Reveal at={at(0, 3)}><T heading size={150} weight={800} color={t.accents[0]} align="center">{str(params.word)}</T></Reveal>
      <Reveal at={at(1, 3)}><T size={52} align="center" style={{maxWidth: 1400}}>{str(params.meaning)}</T></Reveal>
      <Reveal at={at(2, 3)} style={{display: str(params.sentence) ? undefined : 'none', borderTop: `4px solid ${t.line}`, paddingTop: 40}}>
        <T size={46} color={t.soft} align="center" style={{maxWidth: 1400}}><Marked text={str(params.sentence)} mark={str(params.word)} at={at(2, 3) + 20} /></T>
      </Reveal>
    </Area>
  );
};

/** Lines of a poem or passage, read one by one with the key word marked. */
export const LesPassage: React.FC = () => {
  const {params, frame} = useScene();
  const t = useTheme();
  const at = useAt();
  const lines = list(params.lines);
  const marks = list(params.marks);
  return (
    <Area style={{alignItems: 'center', gap: 30}}>
      {lines.map((line, i) => {
        const current = frame >= at(i, lines.length) && (i === lines.length - 1 || frame < at(i + 1, lines.length));
        return (
          <Reveal key={line} at={at(i, lines.length)}>
            <T heading size={fit(line, 60, 40, 40)} weight={700} align="center" color={current ? t.ink : t.soft}><Marked text={line} mark={marks[i] ?? ''} at={at(i, lines.length) + 16} /></T>
          </Reveal>
        );
      })}
      <Reveal at={at(lines.length - 1, lines.length) + 30} style={{marginTop: 36}}><T size={38} color={t.accents[2]} weight={700} align="center">{str(params.note)}</T></Reveal>
    </Area>
  );
};

/** One idea at a time, large; the next one takes its place. */
export const LesFocus: React.FC = () => {
  const {params, frame} = useScene();
  const t = useTheme();
  const at = useAt();
  const points = list(params.points);
  const tags = list(params.tags);
  let now = 0;
  points.forEach((_, i) => { if (frame >= at(i, points.length)) now = i; });
  const span = useSpan();
  return (
    <>
      <Area style={{alignItems: 'center'}}>
        <Reveal key={now} at={at(now, points.length)}>
          {tags[now] ? <T heading size={96} weight={800} color={t.accents[now % 3]} align="center">{tags[now]}</T> : null}
          <T heading size={fit(points[now] ?? '', 70, 42, 100)} weight={700} align="center" style={{maxWidth: 1480}}><Spoken text={points[now] ?? ''} span={span(now, points.length)} /></T>
        </Reveal>
      </Area>
      {points.length > 1 ? (
        <div style={{position: 'absolute', left: 0, right: 0, bottom: 56, display: 'flex', justifyContent: 'center', gap: 22}}>
          {points.map((point, i) => <div key={point} style={{width: i === now ? 56 : 20, height: 20, borderRadius: 20, background: i <= now ? t.accents[i % 3] : t.line}} />)}
        </div>
      ) : null}
    </>
  );
};

export const LESSON_LAYOUTS: Record<string, React.FC> = {
  les_title: LesTitle, les_question: LesQuestion, les_picture_side: LesPictureSide, les_picture_full: LesPictureFull,
  les_definition: LesDefinition, les_statement: LesStatement, les_steps: LesSteps, les_equation: LesEquation,
  les_numberline: LesNumberline, les_timeline: LesTimeline, les_compare: LesCompare, les_myth: LesMyth, les_quiz: LesQuiz,
  les_think: LesThink, les_example: LesExample, les_cycle: LesCycle, les_map: LesMap, les_recap: LesRecap, les_word: LesWord,
  les_passage: LesPassage, les_focus: LesFocus,
};
