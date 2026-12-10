import React from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import type {ArrayBlocksParams} from './array-blocks.meta.ts';
import {Canvas, Title, Txt, accentOf, clamp01, lerp, readable, reveal, titleHeight, useBase, window01, type Base} from '../lib/kit.tsx';
import {decompose, regroupStates, fitBaseTen, fitGrid, columnSlots, tallyGroups, type Level, type Slot} from '../lib/blocks.ts';
import {textWidth} from '../lib/text.ts';

// Column words for the base-ten heading. Hindi and Gujarati wording is pending native review.
type Words = {hundreds: string; tens: string; ones: string};
const WORDS: Record<string, {plural: Words; one: Words}> = {
  en: {plural: {hundreds: 'hundreds', tens: 'tens', ones: 'ones'}, one: {hundreds: 'hundred', tens: 'ten', ones: 'one'}},
  hi: {plural: {hundreds: 'सैकड़े', tens: 'दहाइयाँ', ones: 'इकाइयाँ'}, one: {hundreds: 'सैकड़ा', tens: 'दहाई', ones: 'इकाई'}},
  gu: {plural: {hundreds: 'સેંકડા', tens: 'દશકા', ones: 'એકમ'}, one: {hundreds: 'સેંકડો', tens: 'દશક', ones: 'એકમ'}},
};
const wordsFor = (lang: string) => WORDS[(lang || 'en').slice(0, 2).toLowerCase()] ?? WORDS.en;

type Common = {params: ArrayBlocksParams; time: PanelRenderProps<ArrayBlocksParams>['time']; base: Base; width: number; height: number; top: number; lang: string};

// ------------------------------------------------------------------------------------------------ array

const Counter: React.FC<{x: number; y: number; size: number; shape: 'counter' | 'square'; fill: string; opacity: number; scale: number; stroke?: string}> = ({x, y, size, shape, fill, opacity, scale, stroke}) => {
  if (scale <= 0.001 || opacity <= 0.001) return null;
  const s = size * scale;
  return shape === 'square'
    ? <rect x={x + (size - s) / 2} y={y + (size - s) / 2} width={s} height={s} rx={size * 0.1} fill={fill} opacity={opacity} stroke={stroke} strokeWidth={stroke ? 2 : 0} />
    : <circle cx={x + size / 2} cy={y + size / 2} r={s / 2} fill={fill} opacity={opacity} stroke={stroke} strokeWidth={stroke ? 2 : 0} />;
};

const ArrayView: React.FC<Common> = ({params, time, base, width, height, top}) => {
  const {fs, u, s} = base;
  const rows = params.rows ?? 1, cols = params.cols ?? 1, shape = params.shape ?? 'counter';
  const N = rows * cols;
  const part = params.partition && (params.partition.axis === 'cols' ? params.partition.at < cols : params.partition.at < rows) ? params.partition : undefined;
  const hls = params.highlights ?? [];
  const showCounts = !!params.showCounts;
  const total = rows * cols;

  // labels that sit below (or beside) the array
  const partLabels = part ? (part.axis === 'cols'
    ? [`${rows} × ${part.at} = ${rows * part.at}`, `${rows} × ${cols - part.at} = ${rows * (cols - part.at)}`]
    : [`${part.at} × ${cols} = ${part.at * cols}`, `${rows - part.at} × ${cols} = ${(rows - part.at) * cols}`]) : [];
  const productText = params.showProduct ? `${rows} × ${cols} = ${total}` : '';
  const hlTexts = hls.map((h, i) => {
    const rr = h.rows ?? [0, rows - 1], cc = h.cols ?? [0, cols - 1];
    return {text: `${h.label}: ${(rr[1] - rr[0] + 1) * (cc[1] - cc[0] + 1)}`, color: h.color ?? i + 1, has: !!h.label, k: i};
  }).filter((h) => h.has);

  const lineH = fs * 1.55;
  const leftReserve = showCounts ? fs * 2.5 : 0;
  const topReserve = showCounts ? fs * 1.6 : 0;
  const sideLabelW = part && part.axis === 'rows' ? Math.max(...partLabels.map((t) => textWidth(t, fs, 700))) + fs * 0.7 : 0;
  // the column-axis part labels sit under their parts; when they would collide the second one drops to its own line
  const bottomLines = (productText ? 1 : 0) + (part && part.axis === 'cols' ? 1 : 0) + (hlTexts.length ? 1 : 0);

  const areaW = width - leftReserve - sideLabelW - fs * 0.9;
  const areaH = height - top - topReserve - bottomLines * lineH - fs * 0.4;
  const exC = part && part.axis === 'cols' ? 1 : 0, exR = part && part.axis === 'rows' ? 1 : 0;
  const g = fitGrid(rows, cols, areaW, areaH, 0.18, exC, exR);
  const cell = Math.min(g.cell, fs * 3.1);
  const gap = cell * 0.18;
  const gw = cols * cell + (cols - 1) * gap, gh = rows * cell + (rows - 1) * gap;
  const exW = exC * cell, exH = exR * cell;
  const blockH = topReserve + gh + exH + bottomLines * lineH;
  const gx0 = leftReserve + fs * 0.45 + (areaW - gw) / 2, gy0 = top + topReserve + Math.max(0, (height - top - blockH) / 2);

  const gapMs = Math.min(70, 1400 / Math.max(1, N));
  const splitP = part ? time.progress(part.split, 900, {easing: 'inOut', fallbackMs: 3500}) : 0;
  const hlP = hls.map((h) => time.progress(h.at, 600, {easing: 'inOut', fallbackMs: 4500}));
  const anyHl = hlP.length ? Math.max(...hlP) : 0;
  const revealEnd = 300 + N * gapMs + 300;

  const cells: React.ReactNode[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    const inB = part ? (part.axis === 'cols' ? c >= part.at : r >= part.at) : false;
    const shift = part ? (inB ? 0.5 : -0.5) * (part.axis === 'cols' ? exW : exH) * splitP : 0;
    const x = gx0 + c * (cell + gap) + (part && part.axis === 'cols' ? shift : 0);
    const y = gy0 + r * (cell + gap) + (part && part.axis === 'rows' ? shift : 0);
    const p = reveal(time, undefined, i, {baseMs: 300, gapMs, ms: 380, easing: 'back'});
    let fill = accentOf(s, 0).solid;
    if (part) fill = splitP > 0.5 ? accentOf(s, inB ? 1 : 0).solid : fill;
    let inHl = -1;
    hls.forEach((h, k) => {
      const rr = h.rows ?? [0, rows - 1], cc = h.cols ?? [0, cols - 1];
      if (r >= rr[0] && r <= rr[1] && c >= cc[0] && c <= cc[1] && hlP[k] > 0.5) inHl = k;
    });
    if (inHl >= 0) fill = accentOf(s, hls[inHl].color ?? inHl + 1).solid;
    const dim = inHl < 0 && anyHl > 0 ? lerp(1, 0.32, anyHl) : 1;
    cells.push(<Counter key={i} x={x} y={y} size={cell} shape={shape} fill={fill} opacity={dim} scale={p} />);
  }

  const spread = splitP * 0.5;
  const shiftX = part && part.axis === 'cols' ? exW * spread : 0, shiftY = part && part.axis === 'rows' ? exH * spread : 0;
  const gridL = gx0 - shiftX, gridR = gx0 + gw + shiftX;
  const bracketOp = clamp01(time.progress(undefined, 500, {fallbackMs: 300}) * 1.2);
  const bx = gridL - cell * 0.35;
  const by = gy0 - shiftY - cell * 0.35;
  const fadeIn = (afterMs: number) => time.progress(undefined, 500, {fallbackMs: afterMs});
  const partCx = part && part.axis === 'cols'
    ? [gx0 + (part.at * (cell + gap) - gap) / 2 - shiftX, gx0 + part.at * (cell + gap) + ((cols - part.at) * (cell + gap) - gap) / 2 + shiftX]
    : [0, 0];
  const dropSecond = part && part.axis === 'cols' && Math.abs(partCx[0] - partCx[1]) < (textWidth(partLabels[0], fs, 700) + textWidth(partLabels[1], fs, 700)) / 2 + fs * 0.8;
  const baseY = gy0 + gh + exH;
  let line = 0;
  const nodes: React.ReactNode[] = [];
  if (part && part.axis === 'cols') {
    const y1 = baseY + lineH * (line + 0.55);
    nodes.push(
      <Txt key="pa" x={partCx[0]} y={y1} text={partLabels[0]} fs={fs} fill={readable(s, accentOf(s, 0).solid)} weight={700} opacity={splitP} />,
      <Txt key="pb" x={partCx[1]} y={dropSecond ? y1 + lineH : y1} text={partLabels[1]} fs={fs} fill={readable(s, accentOf(s, 1).solid)} weight={700} opacity={splitP} />,
    );
    line += dropSecond ? 2 : 1;
  }
  if (part && part.axis === 'rows') {
    const rowsA = part.at, rowsB = rows - part.at;
    const yA = gy0 + ((rowsA * (cell + gap) - gap) / 2) - shiftY, yB = gy0 + rowsA * (cell + gap) + (rowsB * (cell + gap) - gap) / 2 + shiftY;
    nodes.push(
      <Txt key="pa" x={gridR + fs * 0.5} y={yA} text={partLabels[0]} fs={fs} fill={readable(s, accentOf(s, 0).solid)} weight={700} anchor="start" opacity={splitP} />,
      <Txt key="pb" x={gridR + fs * 0.5} y={yB} text={partLabels[1]} fs={fs} fill={readable(s, accentOf(s, 1).solid)} weight={700} anchor="start" opacity={splitP} />,
    );
  }
  if (productText) {
    nodes.push(<Txt key="prod" x={gx0 + gw / 2} y={baseY + lineH * (line + 0.55) + (line === 0 ? fs * 0.2 : 0)} text={productText} fs={fs * 1.15} fill={s.ink} weight={800} opacity={fadeIn(revealEnd)} />);
    line += 1;
  }
  if (hlTexts.length) {
    const widths = hlTexts.map((h) => textWidth(h.text, fs, 700) + fs * 1.2);
    const sum = widths.reduce((a, b) => a + b, 0) + (hlTexts.length - 1) * fs * 0.8;
    let x = gx0 + gw / 2 - sum / 2;
    hlTexts.forEach((h, j) => {
      const col = accentOf(s, h.color).solid, o = hlP[h.k];
      const y = baseY + lineH * (line + 0.55);
      nodes.push(
        <g key={'hl' + j} opacity={o}>
          <rect x={x} y={y - fs * 0.28} width={fs * 0.56} height={fs * 0.56} rx={fs * 0.1} fill={col} />
          <Txt x={x + fs * 0.8} y={y} text={h.text} fs={fs} fill={readable(s, col)} weight={700} anchor="start" />
        </g>,
      );
      x += widths[j] + fs * 0.8;
    });
  }

  return (
    <g>
      {showCounts && (
        <g opacity={bracketOp}>
          <path d={`M${bx + cell * 0.12} ${gy0 - shiftY}L${bx} ${gy0 - shiftY}L${bx} ${gy0 + gh + shiftY}L${bx + cell * 0.12} ${gy0 + gh + shiftY}`} fill="none" stroke={s.inkSoft} strokeWidth={3 * u} strokeLinecap="round" strokeLinejoin="round" />
          <Txt x={bx - fs * 0.35} y={gy0 + gh / 2} text={String(rows)} fs={fs} fill={s.ink} weight={700} anchor="end" />
          <path d={`M${gridL} ${by + cell * 0.12}L${gridL} ${by}L${gridR} ${by}L${gridR} ${by + cell * 0.12}`} fill="none" stroke={s.inkSoft} strokeWidth={3 * u} strokeLinecap="round" strokeLinejoin="round" />
          <Txt x={(gridL + gridR) / 2} y={by - fs * 0.62} text={String(cols)} fs={fs} fill={s.ink} weight={700} />
        </g>
      )}
      {part && splitP > 0.02 && (
        part.axis === 'cols'
          ? <line x1={gx0 + part.at * (cell + gap) - gap / 2} y1={gy0 - cell * 0.1} x2={gx0 + part.at * (cell + gap) - gap / 2} y2={gy0 + gh + cell * 0.1} stroke={s.inkSoft} strokeWidth={3 * u} strokeDasharray={`${8 * u} ${8 * u}`} opacity={splitP * 0.7} />
          : <line x1={gx0 - cell * 0.1} y1={gy0 + part.at * (cell + gap) - gap / 2} x2={gridR + cell * 0.1} y2={gy0 + part.at * (cell + gap) - gap / 2} stroke={s.inkSoft} strokeWidth={3 * u} strokeDasharray={`${8 * u} ${8 * u}`} opacity={splitP * 0.7} />
      )}
      {cells}
      {nodes}
    </g>
  );
};

// ------------------------------------------------------------------------------------------------ base ten

type Counts = {hundreds: number; tens: number; ones: number};
const LEVELS: {key: keyof Counts; lvl: Level; accent: number}[] = [{key: 'hundreds', lvl: 2, accent: 0}, {key: 'tens', lvl: 1, accent: 1}, {key: 'ones', lvl: 0, accent: 2}];

const Tile: React.FC<{slot: Slot; lvl: Level; fill: string; line: string; opacity: number; scale?: number; outline?: string}> = ({slot, lvl, fill, line, opacity, scale = 1, outline}) => {
  if (opacity <= 0.001 || scale <= 0.001) return null;
  const w = slot.w * scale, h = slot.h * scale, x = slot.x + (slot.w - w) / 2, y = slot.y + (slot.h - h) / 2;
  const c = lvl === 2 ? slot.w / 10 : lvl === 1 ? slot.w : slot.w;
  const sub: React.ReactNode[] = [];
  if (lvl === 2) for (let k = 1; k < 10; k++) { sub.push(<line key={'v' + k} x1={x + (w * k) / 10} y1={y} x2={x + (w * k) / 10} y2={y + h} />, <line key={'h' + k} x1={x} y1={y + (h * k) / 10} x2={x + w} y2={y + (h * k) / 10} />); }
  if (lvl === 1) for (let k = 1; k < 10; k++) sub.push(<line key={'h' + k} x1={x} y1={y + (h * k) / 10} x2={x + w} y2={y + (h * k) / 10} />);
  return (
    <g opacity={opacity}>
      <rect x={x} y={y} width={w} height={h} rx={Math.max(2, c * 0.12)} fill={fill} stroke={outline} strokeWidth={outline ? 4 : 0} />
      <g stroke={line} strokeWidth={Math.max(1, c * 0.06)} opacity={0.55}>{sub}</g>
    </g>
  );
};

const BaseTenView: React.FC<Common> = ({params, time, base, width, height, top, lang}) => {
  const {fs, u, s} = base;
  const rg = params.regroup;
  const mode = rg?.mode ?? 'break';
  const rs = rg ? regroupStates(params.value ?? 0, rg.from, mode) : null;
  const d = rs ? rs.before : decompose(params.value ?? 0);
  const after = rs ? rs.after : null;
  const words = wordsFor(lang);
  const showValue = params.showValue !== false;
  const valueH = showValue ? fs * 1.9 : 0, headH = fs * 1.9;
  const gap = Math.max(16, width * 0.02);
  const areaH = height - top - valueH - headH - 12;
  const states = after ? [d, after] : [d];
  const fit = fitBaseTen(states, width - 8, areaH, 0, gap);
  const c = fit.c;
  const ox = 4;
  // centre each column's tiles in its column, and the whole block in the free height, using the largest state so nothing jumps during a regrouping
  const maxOf = (key: keyof Counts) => Math.max(...states.map((q) => q[key]));
  const exts = LEVELS.map(({key, lvl}) => { const sl = columnSlots(lvl, maxOf(key), c, {...fit.boxes[lvl], x: 0, y: 0}); return {w: sl.length ? Math.max(...sl.map((q) => q.x + q.w)) : 0, h: sl.length ? Math.max(...sl.map((q) => q.y + q.h)) : 0}; });
  const shiftY = Math.max(0, (areaH - Math.max(...exts.map((e) => e.h))) / 2);
  const oy = top + valueH + headH + shiftY, dy = 0;
  const placeBox = (lvl: Level): Slot => { const e = exts[lvl === 2 ? 0 : lvl === 1 ? 1 : 2], b = fit.boxes[lvl]; return {...b, x: b.x + Math.max(0, (b.w - e.w) / 2), y: dy, w: b.w - Math.max(0, (b.w - e.w) / 2)}; };
  const slotsFor = (q: Counts) => ({2: columnSlots(2, q.hundreds, c, placeBox(2)), 1: columnSlots(1, q.tens, c, placeBox(1)), 0: columnSlots(0, q.ones, c, placeBox(0))});
  const slotsBefore = slotsFor(d);
  const slotsAfter = after ? slotsFor(after) : slotsBefore;
  const t = rg ? time.progress(rg.at, 1500, {easing: 'linear', fallbackMs: 3500}) : 0;
  const colOf = (lvl: Level) => accentOf(s, LEVELS.find((l) => l.lvl === lvl)!.accent).solid;
  const nodes: React.ReactNode[] = [];

  // the tiles that stay put
  let order = 0;
  const totalTiles = d.hundreds + d.tens + d.ones;
  const gapMs = Math.min(110, 1300 / Math.max(1, totalTiles));
  const moving = rg && after ? {from: rg.from, mode} : null;
  const lvlOf = (k: 'hundreds' | 'tens' | 'ones'): Level => (k === 'hundreds' ? 2 : k === 'tens' ? 1 : 0);
  LEVELS.forEach(({key, lvl}) => {
    slotsBefore[lvl].forEach((sl, i) => {
      const p = reveal(time, undefined, order++, {baseMs: 250, gapMs, ms: 400, easing: 'back'});
      const isBroken = moving && moving.mode === 'break' && key === moving.from && i === d[key] - 1;
      const isMade = moving && moving.mode === 'make' && key === moving.from && i >= d[key] - 10;
      if (isBroken) {
        // the tile that gets broken: pulses, then hands over to its pieces
        const pulse = window01(t, 0, 0.22), gone = t >= 0.25 ? 0 : 1;
        nodes.push(<Tile key={`b-${key}-${i}`} slot={sl} lvl={lvl} fill={colOf(lvl)} line={s.bg} opacity={gone * p} scale={p * (1 + 0.04 * Math.sin(pulse * Math.PI))} outline={pulse > 0 ? s.ink : undefined} />);
      } else if (isMade) {
        const pulse = window01(t, 0, 0.3);
        nodes.push(<Tile key={`m-${key}-${i}`} slot={sl} lvl={lvl} fill={colOf(lvl)} line={s.bg} opacity={(t >= 0.3 ? 0 : 1) * p} scale={p} outline={pulse > 0 && t < 0.3 ? s.ink : undefined} />);
      } else {
        nodes.push(<Tile key={`s-${key}-${i}`} slot={sl} lvl={lvl} fill={colOf(lvl)} line={s.bg} opacity={p} scale={p} />);
      }
    });
  });

  if (moving && after) {
    const from = moving.from;
    const fromLvl = lvlOf(from);
    if (moving.mode === 'break') {
      const below = (fromLvl - 1) as Level;
      const bkey: 'tens' | 'ones' = below === 1 ? 'tens' : 'ones';
      const src = slotsBefore[fromLvl][d[from] - 1];
      for (let k = 0; k < 10; k++) {
        const tgt = slotsAfter[below][d[bkey] + k];
        const startSlot: Slot = fromLvl === 2 ? {x: src.x + k * c, y: src.y, w: c, h: 10 * c} : {x: src.x, y: src.y + k * c, w: c, h: c};
        const mp = window01(t, 0.25 + k * 0.035, 0.7 + k * 0.03);
        const e = mp * mp * (3 - 2 * mp);
        const cur: Slot = {x: lerp(startSlot.x, tgt.x, e), y: lerp(startSlot.y, tgt.y, e), w: lerp(startSlot.w, tgt.w, e), h: lerp(startSlot.h, tgt.h, e)};
        nodes.push(<Tile key={`pc-${k}`} slot={cur} lvl={below} fill={colOf(below)} line={s.bg} opacity={t >= 0.25 ? 1 : 0} />);
      }
    } else {
      const above = (fromLvl + 1) as Level;
      const akey: 'tens' | 'hundreds' = above === 1 ? 'tens' : 'hundreds';
      const tgt = slotsAfter[above][d[akey]]; // the new tile
      for (let k = 0; k < 10; k++) {
        const src = slotsBefore[fromLvl][d[from] - 10 + k];
        const endSlot: Slot = above === 1 ? {x: tgt.x, y: tgt.y + k * c, w: c, h: c} : {x: tgt.x + k * c, y: tgt.y, w: c, h: 10 * c};
        const endLvl = fromLvl;
        const mp = window01(t, 0.3 + k * 0.03, 0.75 + k * 0.02);
        const e = mp * mp * (3 - 2 * mp);
        const cur: Slot = {x: lerp(src.x, endSlot.x, e), y: lerp(src.y, endSlot.y, e), w: lerp(src.w, endSlot.w, e), h: lerp(src.h, endSlot.h, e)};
        const pieceOp = t >= 0.3 ? 1 - window01(t, 0.82, 0.95) : 0;
        nodes.push(<Tile key={`pm-${k}`} slot={cur} lvl={endLvl} fill={colOf(endLvl)} line={s.bg} opacity={pieceOp} />);
      }
      const newOp = window01(t, 0.82, 0.95);
      nodes.push(<Tile key="new" slot={tgt} lvl={above} fill={colOf(above)} line={s.bg} opacity={newOp} />);
    }
  }

  // headings and counts
  const shown = (key: keyof Counts) => (after && t > 0.5 ? after[key] : d[key]);
  const heads = LEVELS.map(({key, lvl}) => {
    const box = fit.boxes[lvl];
    const cx = ox + box.x + box.w / 2;
    const col = colOf(lvl);
    const n = shown(key);
    const word = params.labels?.[key] ?? (n === 1 ? words.one[key] : words.plural[key]);
    const y0 = top + valueH + shiftY;
    return (
      <g key={'h' + key} opacity={clamp01(time.progress(undefined, 500, {fallbackMs: 200}))}>
        <Txt x={cx} y={y0 + fs * 0.7} text={`${n} ${word}`} fs={fs} fill={readable(s, col)} weight={700} />
        <rect x={ox + box.x} y={y0 + fs * 1.45} width={box.w} height={4 * u} rx={2 * u} fill={col} opacity={0.9} />
      </g>
    );
  });
  const valueText = String(params.value ?? 0);

  return (
    <g>
      {showValue && <Txt x={width / 2} y={top + valueH / 2} text={valueText} fs={fs * 1.5} fill={s.ink} weight={800} opacity={clamp01(time.progress(undefined, 500, {fallbackMs: 200}))} />}
      <g transform={`translate(${ox} ${oy})`}>{nodes}</g>
      {heads}
    </g>
  );
};

// ------------------------------------------------------------------------------------------------ tally

const TallyView: React.FC<Common> = ({params, time, base, width, height, top}) => {
  const {fs, s} = base;
  const n = params.count ?? 0;
  const {full, rest} = tallyGroups(n);
  const G = full + (rest > 0 ? 1 : 0);
  const footH = fs * 2.3;
  const W = width - 16, H = height - top - footH - 8;
  let best = {s: 0, cols: 1, rows: 1};
  for (let cols = 1; cols <= Math.max(1, G); cols++) {
    const rows = Math.ceil(G / cols);
    const gwid = Math.min(W / (cols + (cols - 1) * 0.35), (H / (rows + (rows - 1) * 0.35)) / 0.85);
    if (gwid > best.s) best = {s: gwid, cols, rows};
  }
  const gw = Math.min(best.s, fs * 7), gh = gw * 0.85, gx = gw * 0.35;
  const totalW = best.cols * gw + (best.cols - 1) * gx, totalH = best.rows * gh + (best.rows - 1) * gx;
  const x0 = (width - totalW) / 2, y0 = top + Math.max(0, (H - totalH) / 2);
  const sw = Math.max(4, gw * 0.05);
  const strokeGap = Math.min(260, 4600 / Math.max(1, n));
  let done = 0;
  const marks: React.ReactNode[] = [];
  let idx = 0;
  for (let gI = 0; gI < G; gI++) {
    const cnt = gI < full ? 5 : rest;
    const gxp = x0 + (gI % best.cols) * (gw + gx), gyp = y0 + Math.floor(gI / best.cols) * (gh + gx);
    for (let k = 0; k < cnt; k++, idx++) {
      const p = time.progress(undefined, 260, {easing: 'out', fallbackMs: 350 + idx * strokeGap});
      if (p >= 0.999) done += 1;
      const diag = k === 4;
      const x1 = diag ? gxp - gw * 0.06 : gxp + gw * (0.1 + 0.2 * k), y1 = diag ? gyp + gh * 0.78 : gyp + gh * 0.08;
      const x2 = diag ? gxp + gw * 1.0 : x1, y2 = diag ? gyp + gh * 0.22 : gyp + gh * 0.92;
      marks.push(<line key={idx} x1={x1} y1={y1} x2={x2} y2={y2} stroke={diag ? accentOf(s, 1).solid : accentOf(s, 0).solid} strokeWidth={sw} strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - p} opacity={p > 0 ? 1 : 0} />);
    }
  }
  const endMs = 350 + n * strokeGap + 300;
  return (
    <g>
      {marks}
      <Txt x={width / 2} y={top + H + footH * 0.55} text={String(n)} fs={fs * 1.6} fill={s.ink} weight={800} opacity={clamp01(time.progress(undefined, 450, {fallbackMs: endMs}))} />
    </g>
  );
};

// ------------------------------------------------------------------------------------------------ groups

/** Best (cell, columns) for `n` square cells inside w x h. */
function bestGrid(n: number, w: number, h: number): {cell: number; ic: number; ir: number} {
  let best = {cell: 0, ic: 1, ir: n};
  for (let ic = 1; ic <= Math.max(1, n); ic++) { const ir = Math.ceil(n / ic), cell = Math.min(w / ic, h / ir); if (cell > best.cell) best = {cell, ic, ir}; }
  return best;
}

const GroupsView: React.FC<Common> = ({params, time, base, width, height, top}) => {
  const {fs, u, s} = base;
  const groups = params.groups ?? [];
  const k = groups.length, total = groups.reduce((a, b) => a + b, 0);
  const labelH = fs * 1.5, exprH = fs * 1.9;
  const W = width - 16, H = height - top - exprH - 8;
  const gapG = Math.max(18, width * 0.025);
  // counters sit in near-square blocks; the box of every group has the size of the largest block
  const dims = groups.map((n) => { const ic = Math.max(1, Math.ceil(Math.sqrt(Math.max(1, n)))); return {ic, ir: Math.ceil(Math.max(1, n) / ic)}; });
  const maxIc = Math.max(1, ...dims.map((q) => q.ic)), maxIr = Math.max(1, ...dims.map((q) => q.ir));
  let layout = {cols: k, rows: 1, cell: 0};
  for (let cols = 1; cols <= k; cols++) {
    const rows = Math.ceil(k / cols);
    const cell = Math.min((W - (cols - 1) * gapG) / cols / (maxIc + 0.7), (H - (rows - 1) * gapG) / rows / (maxIr + 0.7 + labelH / Math.max(1, fs * 2)));
    if (cell > layout.cell) layout = {cols, rows, cell};
  }
  const merged = bestGrid(Math.max(1, total), W - 16, H - 16);
  const cell = Math.min(layout.cell, merged.cell, fs * 3);
  const pad = cell * 0.35;
  const bw = maxIc * cell + 2 * pad, bh = maxIr * cell + 2 * pad;
  const rowsN = layout.rows, colsN = layout.cols;
  const gridW = colsN * bw + (colsN - 1) * gapG, gridH = rowsN * (bh + labelH) + (rowsN - 1) * gapG;
  const gx = (width - gridW) / 2, gy = top + Math.max(0, (H - gridH) / 2);
  const m = params.merge ? time.progress(params.merge, 1300, {easing: 'inOut', fallbackMs: 4500}) : 0;
  const boxOp = 1 - window01(m, 0, 0.35);
  const mic = merged.ic, mir = Math.ceil(Math.max(1, total) / mic);
  const mx0 = (width - mic * cell) / 2, my0 = top + (H - mir * cell) / 2;
  const nodes: React.ReactNode[] = [];
  const boxes: React.ReactNode[] = [];
  let gi = 0;
  groups.forEach((n, g) => {
    const col = g % colsN, row = Math.floor(g / colsN);
    const bx = gx + col * (bw + gapG), by = gy + row * (bh + labelH + gapG);
    const {ic, ir} = dims[g];
    const ix = bx + (bw - ic * cell) / 2, iy = by + (bh - ir * cell) / 2;
    const color = accentOf(s, g);
    const gp = reveal(time, undefined, g, {baseMs: 250, gapMs: 400, ms: 450});
    boxes.push(
      <g key={'b' + g} opacity={gp * boxOp}>
        <rect x={bx} y={by} width={bw} height={bh} rx={14 * u} fill={color.soft} stroke={color.solid} strokeWidth={3 * u} />
        <Txt x={bx + bw / 2} y={by + bh + labelH * 0.55} text={params.groupLabels?.[g] ?? String(n)} fs={fs} fill={readable(s, color.solid)} weight={700} />
      </g>,
    );
    for (let q = 0; q < n; q++, gi++) {
      const sx = ix + (q % ic) * cell, sy = iy + Math.floor(q / ic) * cell;
      const tx = mx0 + (gi % mic) * cell, ty = my0 + Math.floor(gi / mic) * cell;
      const mp = window01(m, 0.1 + (gi / Math.max(1, total)) * 0.3, 0.7 + (gi / Math.max(1, total)) * 0.3);
      const e = mp * mp * (3 - 2 * mp);
      const p = reveal(time, undefined, gi, {baseMs: 350 + g * 150, gapMs: 60, ms: 350, easing: 'back'});
      nodes.push(<Counter key={'c' + gi} x={lerp(sx, tx, e)} y={lerp(sy, ty, e)} size={cell} shape="counter" fill={color.solid} opacity={1} scale={p * 0.88} />);
    }
  });
  const expr = groups.join(' + ');
  const fe = fs * 1.25, wExpr = textWidth(expr, fe, 800), wTot = textWidth(`= ${total}`, fe, 800), sp = fe * 0.25;
  const exCentred = (width - wExpr) / 2, exFull = (width - (wExpr + sp + wTot)) / 2;
  const ex = lerp(exCentred, exFull, window01(m, 0.5, 1)), ey = top + H + exprH * 0.55;
  return (
    <g>
      {boxes}
      <rect x={mx0 - pad} y={my0 - pad} width={mic * cell + 2 * pad} height={mir * cell + 2 * pad} rx={14 * u} fill={s.faint} stroke={s.line} strokeWidth={3 * u} opacity={window01(m, 0.55, 1)} />
      {nodes}
      <Txt x={ex} y={ey} text={expr} fs={fe} fill={s.ink} weight={800} anchor="start" opacity={clamp01(time.progress(undefined, 400, {fallbackMs: 1800}))} />
      <Txt x={ex + wExpr + sp} y={ey} text={`= ${total}`} fs={fe} fill={s.ink} weight={800} anchor="start" opacity={window01(m, 0.6, 1)} />
    </g>
  );
};

// ------------------------------------------------------------------------------------------------ entry

export const ArrayBlocks: React.FC<PanelRenderProps<ArrayBlocksParams>> = ({params, time, width, height, lang}) => {
  const base = useBase(width, height);
  const top = titleHeight(params.title, base.fs);
  const common: Common = {params, time, base, width, height, top, lang};
  return (
    <Canvas width={width} height={height}>
      <Title title={params.title} base={base} opacity={clamp01(time.progress(undefined, 500) * 2)} />
      {params.mode === 'array' && <ArrayView {...common} />}
      {params.mode === 'base_ten' && <BaseTenView {...common} />}
      {params.mode === 'tally' && <TallyView {...common} />}
      {params.mode === 'groups' && <GroupsView {...common} />}
    </Canvas>
  );
};
