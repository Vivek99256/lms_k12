// Draws ONE shot of a science scene at scene time t: environment, apparatus, media, running processes and the camera. Pure function of
// (shot, t, spoken timings): no clocks, no randomness, so any frame renders identically in any tab.
import React from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import type {Shot, SObj, SProcess, V3} from './types.ts';
import {MEDIA} from './types.ts';
import {Env, DARK_ENVS} from './envs.tsx';
import {VESSEL_KINDS, Vessel, vesselShape, type VesselKind} from './vessels.tsx';
import {Bottle, Burner, CorkMat, CrystalDish, Crystals, Dropper, GasCylinder, IceBath, Pour, SprayBottle, StirRod, Trophy, Tripod, type PourMode} from './kit.tsx';
import {Chromatography, Distillation, FractionatingTower, SeparatingFunnel, Sublimation} from './rigs.tsx';
import {MicroCoagulate, MicroDissolve, MicroGas, MicroLattice} from './micro2.tsx';
import {Particles, type BeamLocal} from './particles.tsx';
import {Beam, beamSegments} from './beam.tsx';
import {Bench, FilterFunnel, LaserOnStand, Screen, TubeRack} from './apparatus.tsx';
import {Centrifuge, spinState, type SpinProfile} from './centrifuge.tsx';
import {PairSpin, type KidLook} from './kid.tsx';
import {MicroEmulsion, MicroScatter, MicroSettle, Sunbeams, WaterField} from './micro.tsx';
import {cameraAt, ramp, timeOf, type Spoken} from './timeline.ts';

const VESSELS = VESSEL_KINDS;
const prop = (o: SObj, k: string, d: string) => (o.props?.[k] !== undefined ? String(o.props[k]) : d);
const propN = (o: SObj, k: string, d: number) => (typeof o.props?.[k] === 'number' ? (o.props[k] as number) : d);
/** colour between a and b; u is quantised so a slow colour change makes at most ~40 materials per vessel */
const mixHex = (a: string, b: string, u: number) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), Math.round(u * 40) / 40).getHexString();
const num = (p: SProcess | undefined, k: string, d: number) => (typeof p?.params?.[k] === 'number' ? (p!.params![k] as number) : d);
const str = (p: SProcess | undefined, k: string, d: string) => (typeof p?.params?.[k] === 'string' ? (p!.params![k] as string) : d);

export type ShotCtx = {t: number; sents: Spoken[]};

/** Seconds since a process started, its 0..1 progress over [from, to], and whether it has started. */
export function procTime(p: SProcess, c: ShotCtx) {
  const a = timeOf(p.from, c.sents), b = p.to ? timeOf(p.to, c.sents) : a + 2;
  return {a, b, since: c.t - a, u: Math.min(1, Math.max(0, (c.t - a) / Math.max(0.05, b - a)))};
}

export function spinProfile(p: SProcess, c: ShotCtx): SpinProfile {
  const {a, b} = procTime(p, c);
  return {start: a, full: a + num(p, 'rampUp', 3), stop: b, rampUp: num(p, 'rampUp', 3), rampDown: num(p, 'rampDown', 2.2)};
}

const CameraRig: React.FC<{shot: Shot; c: ShotCtx; start: number}> = ({shot, c, start}) => {
  const {camera} = useThree();
  const s = cameraAt(shot.camera, c.sents, c.t, start);
  const cam = camera as THREE.PerspectiveCamera;
  cam.position.set(...s.pos);
  cam.fov = s.fov;
  cam.near = 0.02; cam.far = 600;
  cam.lookAt(...s.look);
  cam.updateProjectionMatrix();
  return null;
};

const visibleAt = (o: SObj, c: ShotCtx) => (!o.show || c.t >= timeOf(o.show, c.sents)) && (!o.hide || c.t < timeOf(o.hide, c.sents));

export const ShotView: React.FC<{shot: Shot; c: ShotCtx; start: number}> = ({shot, c, start}) => {
  const dark = DARK_ENVS.has(shot.env);
  const byId = new Map(shot.objects.map((o) => [o.id, o]));
  const proc = (name: string) => shot.processes.find((p) => p.process === name);

  // --- beam: which vessels it crosses, where, and how each scatters it
  const beamP = proc('beam');
  let beamEl: React.ReactNode = null;
  const beamFor = new Map<string, BeamLocal>();
  if (beamP) {
    const ids = beamP.targets ?? [];
    const laser = byId.get(ids[0]);
    const screen = ids.map((id) => byId.get(id)).find((o) => o?.kind === 'screen');
    if (laser) {
      const y = num(beamP, 'y', 0.32), color = str(beamP, 'color', '#FF3B2F');
      const on = laser.on ? ramp(c.t, timeOf(laser.on, c.sents), 0.15) * (laser.off ? 1 - ramp(c.t, timeOf(laser.off, c.sents), 0.15) : 1) : 0;
      const x0 = laser.pos[0] + 0.24, z = laser.pos[2];
      const xEnd = screen ? screen.pos[0] - 0.005 : x0 + 6;
      const vs = ids.map((id) => byId.get(id)).filter((o): o is SObj => !!o && VESSELS.has(o.kind) && !!o.medium).map((o) => {
        const shape = vesselShape(o.kind as VesselKind), sc = o.size ?? 1;
        const top = shape.base + (shape.height - shape.base) * (o.fill ?? 0.7);
        return {id: o.id, cx: o.pos[0], cz: o.pos[2], r: shape.inner((y - o.pos[1]) / sc) * sc, scatter: MEDIA[o.medium!].scatter, yTop: o.pos[1] + top * sc, yBot: o.pos[1] + shape.base * sc, rOut: (shape.inner((y - o.pos[1]) / sc) + shape.wall) * sc};
      });
      const segs = beamSegments(x0, xEnd, z, vs, y);
      const walls: number[] = [];
      for (const v of vs) { const dz = z - v.cz; if (Math.abs(dz) < v.rOut && y < v.yTop + 0.05) { const h = Math.sqrt(v.rOut * v.rOut - dz * dz); walls.push(v.cx - h, v.cx + h); } }
      for (const v of vs) {
        const o = byId.get(v.id)!; const sc = o.size ?? 1;
        beamFor.set(v.id, {y: (y - o.pos[1]) / sc, z: (z - o.pos[2]) / sc, color, on, width: num(beamP, 'width', 0.03) / sc, scatter: v.scatter});
      }
      beamEl = <Beam from={[x0, y, z]} xEnd={xEnd} segments={segs} on={on} color={color} t={c.t} walls={on > 0 ? walls : []} />;
    }
  }

  // --- filtration: drips feed a receiving vessel whose level rises; residue builds on the paper
  // each filtration pairs one funnel (targets[0]) with one receiving vessel (targets[1]); a shot can run several side by side
  const drips = shot.processes.filter((p) => p.process === 'drip');
  // --- layer separation (e.g. blood after centrifuging)
  const sepP = shot.processes.filter((p) => p.process === 'separate_layers');
  const spinP = proc('spin');
  const spin = spinP ? spinState(spinProfile(spinP, c), c.t, num(spinP, 'revPerSec', 1.5), num(spinP, 'sepTime', 5)) : null;

  const focus: V3 = (shot.micro?.focusX !== undefined ? [Number(shot.micro.focusX), 0.5, 0] : (shot.camera[0]?.look ?? [0, 0.5, 0])) as V3;

  const objects = shot.objects.filter((o) => visibleAt(o, c)).map((o) => {
    const sc = o.size ?? 1;
    let el: React.ReactNode = null;
    if (VESSELS.has(o.kind)) {
      const kind = o.kind as VesselKind;
      const shape = vesselShape(kind);
      const med = o.medium ? MEDIA[o.medium] : null;
      let fill = o.fill ?? 0.7;
      for (const dp of drips.filter((p) => p.targets?.[1] === o.id)) fill = num(dp, 'fill0', 0.1) + (num(dp, 'fill1', 0.4) - num(dp, 'fill0', 0.1)) * procTime(dp, c).u;
      const on = (name: string) => shot.processes.filter((p) => p.process === name && p.targets?.[p.process === 'dose' ? 1 : 0] === o.id);
      for (const p of on('fill_level')) fill = num(p, 'fill0', fill) + (num(p, 'fill1', fill) - num(p, 'fill0', fill)) * smooth01(procTime(p, c).u);
      let color: string | undefined = med?.color, turb = med?.turbidity ?? 0, density = 1, sediment = 0;
      for (const p of on('tint')) { const u = smooth01(procTime(p, c).u); color = mixHex(color ?? '#CFE6F2', str(p, 'color', '#CFE6F2'), u); turb = turb + (num(p, 'turbidity', turb) - turb) * Math.round(u * 40) / 40; }
      for (const p of on('clear')) { const u = smooth01(procTime(p, c).u); color = mixHex(color ?? '#CFE6F2', str(p, 'color', '#D3E6EE'), u); turb = turb + (0.06 - turb) * Math.round(u * 40) / 40; density = 1 - u; sediment = u; }
      const extras: React.ReactNode[] = [];
      for (const p of on('pour')) { const pt = procTime(p, c); extras.push(<Pour key={'pour' + p.from.s} shape={shape} fill={fill} t={c.t} a={pt.a} b={pt.b} color={str(p, 'color', '#FFFFFF')} mode={str(p, 'mode', 'dissolve') as PourMode} n={num(p, 'count', 90)} size={num(p, 'size', 0.022)} satFrac={num(p, 'satFrac', 0.55)} grain={str(p, 'grain', 'crystal') as 'crystal' | 'sand' | 'powder'} seed={o.id.charCodeAt(0) + p.from.s} />); }
      for (const p of on('stir')) { const pt = procTime(p, c); extras.push(<StirRod key={'stir' + p.from.s} shape={shape} t={c.t} a={pt.a} b={pt.b} />); }
      for (const p of on('crystallize')) extras.push(<Crystals key={'cr' + p.from.s} shape={shape} u={procTime(p, c).u} count={num(p, 'count', 30)} size={num(p, 'size', 0.04)} color={str(p, 'color', '#2C7FD4')} shapeKind={str(p, 'shape', 'prism') as 'prism' | 'cube'} seed={o.id.length + p.from.s} />);
      if (sediment > 0) extras.push(<mesh key="sed" position={[0, shape.base + 0.003 + 0.022 * sediment, 0]}><cylinderGeometry args={[shape.inner(shape.base + 0.02) - 0.004, shape.inner(shape.base + 0.02) - 0.004, 0.045 * sediment + 0.001, 40]} /><meshStandardMaterial color="#6E5136" roughness={1} /></mesh>);
      const sp = sepP.find((p) => p.targets?.includes(o.id));
      const separated = sp ? ramp(c.t, procTime(sp, c).a, procTime(sp, c).b - procTime(sp, c).a) : (o.layers && !o.medium ? 1 : 0);
      el = (
        <>
          <Vessel kind={kind} dark={dark} color={color} turbidity={turb} fill={fill} layers={o.layers} separated={separated} />
          {med?.particles && separated < 1 && density > 0.01 ? (
            <Particles shape={shape} fill={fill} kind={med.particles.kind} color={med.particles.color} size={med.particles.size} count={med.particles.count}
              settle={med.particles.settle} t={c.t} seed={o.id.length * 31 + o.id.charCodeAt(0)} dark={dark} beam={beamFor.get(o.id) ?? null} density={density} />
          ) : null}
          {extras}
        </>
      );
    } else if (o.kind === 'laser') {
      const on = o.on ? ramp(c.t, timeOf(o.on, c.sents), 0.15) : 0;
      el = <LaserOnStand h={num(beamP, 'y', 0.32)} on={on} />;
    } else if (o.kind === 'screen') el = <Screen />;
    else if (o.kind === 'bench') el = <Bench />;
    else if (o.kind === 'tube_rack') el = <TubeRack n={2} />;
    else if (o.kind === 'filter_funnel') {
      const med = MEDIA[(o.medium ?? 'muddy_water')];
      const dp = drips.find((p) => p.targets?.[0] === o.id);
      const drip = dp ? procTime(dp, c) : null;
      const recv = dp ? byId.get(dp.targets?.[1] ?? '') : undefined;
      // a true solution leaves nothing on the paper
      const res = med.particles ? (drip ? 0.35 + 0.65 * drip.u : 0.35) : 0;
      el = <FilterFunnel top={1.55} residueColor={med.particles?.color ?? '#6E4E2E'} residue={res} liquidColor={med.color} liquid={drip ? 1 - 0.5 * drip.u : 1} t={c.t} flow={drip && drip.since >= 0 && drip.u < 1 ? 1 : 0} dropColor={recv?.medium ? MEDIA[recv.medium].color : MEDIA.cloudy_filtrate.color} />;
    } else if (o.kind === 'centrifuge' && spin) el = <Centrifuge state={spin} />;
    else if (o.kind === 'burner') el = <Burner on={o.on ? ramp(c.t, timeOf(o.on, c.sents), 0.4) * (o.off ? 1 - ramp(c.t, timeOf(o.off, c.sents), 0.4) : 1) : 0} t={c.t} />;
    else if (o.kind === 'tripod') el = <Tripod h={propN(o, 'h', 1.45)} />;
    else if (o.kind === 'ice_bath') el = <IceBath dark={dark} />;
    else if (o.kind === 'cork_mat') el = <CorkMat />;
    else if (o.kind === 'bottle') el = <Bottle text={prop(o, 'text', '')} color={prop(o, 'color', '#F4F1EA')} />;
    else if (o.kind === 'spray_bottle') el = <SprayBottle color={prop(o, 'color', '#F2C230')} />;
    else if (o.kind === 'trophy') el = <Trophy />;
    else if (o.kind === 'gas_cylinder') el = <GasCylinder color={prop(o, 'color', '#C8372D')} text={prop(o, 'text', '')} />;
    else if (o.kind === 'crystal_dish') el = <CrystalDish t={c.t} color={prop(o, 'color', '#FFFFFF')} shapeKind={prop(o, 'shape', 'prism') as 'prism' | 'cube'} count={propN(o, 'count', 9)} size={propN(o, 'size', 0.06)} />;
    else if (o.kind === 'dropper') {
      const p = shot.processes.find((q) => q.process === 'dose' && q.targets?.[0] === o.id);
      const pt = p ? procTime(p, c) : null;
      el = <Dropper t={c.t} flow={pt && c.t >= pt.a && c.t <= pt.b ? 1 : 0} color={p ? str(p, 'color', '#3E9E3A') : '#3E9E3A'} dropTo={p ? -num(p, 'drop', 0.6) : -0.6} period={p ? num(p, 'period', 0.7) : 0.7} />;
    } else if (o.kind === 'distillation_setup') {
      const p = shot.processes.find((q) => q.process === 'distil' && q.targets?.[0] === o.id);
      el = <Distillation u={p ? procTime(p, c).u : 0} t={c.t} dark={dark} mixColor={prop(o, 'mix', '#DCEBF3')} outColor={prop(o, 'out', '#E4F0F6')} />;
    } else if (o.kind === 'fractionating_tower') {
      const p = shot.processes.find((q) => q.process === 'fractionate' && q.targets?.[0] === o.id);
      el = <FractionatingTower u={p ? procTime(p, c).u : 0} t={c.t} />;
    } else if (o.kind === 'chromatography') {
      const p = shot.processes.find((q) => q.process === 'chromatograph' && q.targets?.[0] === o.id);
      el = <Chromatography u={p ? procTime(p, c).u : 0} dark={dark} colors={prop(o, 'colors', '#2E57D6,#C2399B,#E8B92C').split(',')} travel={prop(o, 'travel', '0.85,0.6,0.35').split(',').map(Number)} />;
    } else if (o.kind === 'separating_funnel') {
      const p = shot.processes.find((q) => q.process === 'drain' && q.targets?.[0] === o.id);
      const pt = p ? procTime(p, c) : null;
      const sp = sepP.find((q) => q.targets?.includes(o.id));
      const mixed = sp ? 1 - ramp(c.t, procTime(sp, c).a, procTime(sp, c).b - procTime(sp, c).a) : 0;
      const open = pt ? ramp(c.t, pt.a - 0.4, 0.4) * (1 - ramp(c.t, pt.b, 0.4)) : 0;
      el = <SeparatingFunnel u={pt ? pt.u : 0} open={open} t={c.t} dark={dark} lower={prop(o, 'lower', '#BFDCEB')} upper={prop(o, 'upper', '#D7A91E')} mixed={mixed} />;
    } else if (o.kind === 'sublimation_setup') {
      const p = shot.processes.find((q) => q.process === 'sublime' && q.targets?.[0] === o.id);
      const heat = o.on ? ramp(c.t, timeOf(o.on, c.sents), 0.5) : p ? ramp(c.t, procTime(p, c).a, 0.5) : 0;
      el = <Sublimation u={p ? procTime(p, c).u : 0} heat={heat} t={c.t} dark={dark} />;
    }
    return el ? <group key={o.id} position={o.pos} rotation={[0, o.rotY ?? 0, 0]} scale={sc}>{el}</group> : null;
  });

  // --- people (only where the shot asks for the textbook's body activity)
  const pairP = proc('pair_spin');
  let pair: React.ReactNode = null;
  if (pairP) {
    const kids = (pairP.targets ?? []).map((id) => byId.get(id)).filter((o): o is SObj => !!o && o.kind === 'kid');
    const prof = spinProfile(pairP, c);
    const st = spinState(prof, c.t, num(pairP, 'revPerSec', 0.42), 1);
    const arrowsAt = typeof pairP.params?.arrowsWord === 'string' ? timeOf({s: Number(pairP.params.arrowsSentence ?? 1), w: String(pairP.params.arrowsWord)}, c.sents) : Infinity;
    const center = kids.length === 2 ? [(kids[0].pos[0] + kids[1].pos[0]) / 2, 0, (kids[0].pos[2] + kids[1].pos[2]) / 2] as V3 : [0, 0, 0] as V3;
    if (kids.length === 2 && kids[0].look && kids[1].look) pair = <group position={center}><PairSpin looks={[kids[0].look as KidLook, kids[1].look as KidLook]} angle={st.angle} speed={st.speed} arrows={ramp(c.t, arrowsAt, 0.4)} /></group>;
  }

  // --- micro worlds and light shafts
  const ms = proc('micro_scatter'), me = proc('micro_emulsion'), mset = proc('micro_settle'), sb = proc('sunbeams');
  const md = proc('micro_dissolve'), ml = proc('micro_lattice'), mg = proc('micro_gas'), mc = proc('micro_coagulate');
  const water = shot.env === 'micro' && !mset && !mg;
  return (
    <>
      <CameraRig shot={shot} c={c} start={start} />
      <Env name={shot.env} focus={focus} />
      {objects}
      {beamEl}
      {pair}
      {/* micro_settle shows a tube in empty space: water molecules outside it would wrongly suggest liquid outside the tube */}
      {water ? <WaterField n={ms ? 260 : ml || mc ? 300 : 420} box={[16, 7, 6]} t={c.t} dim={ms || ml || mc ? 0.55 : 1} /> : null}
      {md ? <MicroDissolve u={procTime(md, c).u} t={c.t} color={str(md, 'color', '#F6EFDF')} /> : null}
      {ml ? <MicroLattice u={procTime(ml, c).u} t={c.t} color={str(ml, 'color', '#3D8BE0')} /> : null}
      {mg ? <MicroGas u={procTime(mg, c).u} t={c.t} colorA={str(mg, 'colorA', '#F4F6FA')} colorB={str(mg, 'colorB', '#E0574F')} /> : null}
      {mc ? <MicroCoagulate u={procTime(mc, c).u} t={c.t} /> : null}
      {ms ? <MicroScatter t={c.t} on={ramp(c.t, procTime(ms, c).a, 0.6)} rays={ramp(c.t, timeOf({s: Number(ms.params?.raysSentence ?? 1), w: String(ms.params?.raysWord ?? '')}, c.sents), 0.8)} /> : null}
      {me ? <MicroEmulsion t={c.t} pin={Array.isArray(me.params?.pin) ? undefined : (me.params?.pinX !== undefined ? [Number(me.params.pinX), Number(me.params.pinY), Number(me.params.pinZ)] : undefined)} highlight={ramp(c.t, timeOf({s: Number(me.params?.hlSentence ?? 1), w: String(me.params?.hlWord ?? '')}, c.sents), 0.5)} /> : null}
      {mset ? <MicroSettle t={c.t} progress={procTime(mset, c).u} arrow={ramp(c.t, timeOf({s: Number(mset.params?.arrowSentence ?? 1), w: String(mset.params?.arrowWord ?? '')}, c.sents), 0.5)} /> : null}
      {sb ? <Sunbeams t={c.t} strength={ramp(c.t, procTime(sb, c).a, 1.2)} shafts={[{x: -3, z: -2, tilt: 0.28, r: 0.6}, {x: 0.5, z: -4, tilt: 0.3, r: 0.85}, {x: 3.5, z: -1.5, tilt: 0.25, r: 0.5}, {x: -0.8, z: 0.5, tilt: 0.32, r: 0.45}, {x: 5.5, z: -5, tilt: 0.27, r: 0.7}]} /> : null}
    </>
  );
};

const smooth01 = (u: number) => u * u * (3 - 2 * u);
