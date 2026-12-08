// Module "model_simplification": the real cricket ball loses its details one by one until only what matters for the question is left (a plain
// sphere falling under gravity); air resistance is switched off on purpose; a car becomes a single point that still shows its motion.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {V3} from '../spec/types';
import type {SceneData} from '../lib/manifest';
import {at} from '../lib/manifest';
import {clamp, ease} from '../lib/anim';
import {Arrow, BlobShadow, CameraRig, Label, PAL, Part, Sky, addV, lerpV} from '../three/common';
import {Guide, buildKeys, type RKey} from '../three/Guide';
import {AirStreams, Ball, Car, Dot, Ruler, SpinArc, Tick, Toggle} from '../three/props';
import {cameraAt, resolveCamera} from '../three/shots';

const G = 9.81, R = 0.7, H0 = 5.2;

export const ModelSimplification: React.FC<{scene: SceneData; frame: number; fps: number; fontReady: boolean}> = ({scene, frame, fps, fontReady}) => {
  const t = frame / fps;
  const sp = scene.spec, S = scene.sentences;
  const P = {dropHeight: H0 - R, carSpeed: 6, ...sp.params};
  const evs = (k: string) => sp.events.filter((x) => x.kind === k).map((e) => ({t: at(e.at, S), v: e.value})).sort((a, b) => a.t - b.t);
  const one = (k: string) => evs(k)[0];
  const stripTex = one('strip_texture'), stripSpin = one('strip_spin'), stripAir = one('strip_air');
  const drops = evs('drop'), airOff = one('air_off'), tick = one('show_tick'), carIn = one('car_in'), toPoint = one('car_to_point'), ballOut = one('ball_out');

  // ---- the hero ball ----
  const detail = stripTex ? 1 - ease.inOutCubic(clamp((t - stripTex.t) / 0.9)) : 1;
  const spinStop = stripSpin ? stripSpin.t : Infinity;
  const tau = Math.max(0, t - spinStop);
  const spinAngle = -6 * (Math.min(t, spinStop) + (tau > 0 ? Math.min(tau, 0.8) - Math.min(tau, 0.8) ** 2 / 1.6 : 0));
  const airOp = stripAir ? 1 - clamp((t - stripAir.t) / 0.7) : 1;
  const spinOp = stripSpin ? 1 - clamp((t - stripSpin.t) / 0.6) : 1;
  const texOp = stripTex ? 1 - clamp((t - stripTex.t) / 0.6) : 1; // wind arrow leaves with the first simplification
  const appear = (t0: number) => clamp((t - t0) / 0.45);

  const Tfall = Math.sqrt((2 * P.dropHeight) / G);
  let ballY = H0;
  let ghostsOf = -1;
  let dropIdx = -1;
  drops.forEach((d, i) => { if (t >= d.t) dropIdx = i; });
  let fallFrac = 0;
  if (dropIdx >= 0) {
    const d = drops[dropIdx], D = d.v ?? 2.4;
    const next = drops[dropIdx + 1];
    const resetStart = next ? next.t - 0.9 : Infinity;
    if (t < d.t + D) { const tr = ((t - d.t) / D) * Tfall; ballY = H0 - 0.5 * G * tr * tr; fallFrac = (t - d.t) / D; ghostsOf = dropIdx; }
    else if (t < resetStart) { ballY = R; fallFrac = 1; ghostsOf = dropIdx; }
    else { ballY = lerp(R, H0, ease.inOutCubic(clamp((t - resetStart) / 0.7))); ghostsOf = t < resetStart + 0.05 ? dropIdx : -1; }
  }
  const out = ballOut ? 1 - ease.inOutCubic(clamp((t - ballOut.t) / 0.6)) : 1;
  const ballPos: V3 = [0, ballY, 0];

  // ---- car ----
  const carSpeed = P.carSpeed;
  const carX = carIn ? -14 + carSpeed * (t - carIn.t) : -40;
  const carPos: V3 = [carX, 0, -3];
  const pDur = toPoint?.v ?? 1.4;
  const pk = toPoint ? ease.inOutCubic(clamp((t - toPoint.t) / pDur)) : 0;
  const carDots: V3[] = [];
  if (toPoint) for (let k = 0; ; k++) { const tk = toPoint.t + pDur + k * 0.5; if (tk > t) break; carDots.push([-14 + carSpeed * (tk - carIn!.t), 0.9, -3]); }

  // ---- camera, guide ----
  const camKeys = useMemo(() => resolveCamera(sp.camera, S), [sp, S]);
  const cam = cameraAt(camKeys, t, {ball: ballPos, guide: sp.guidePlacement.pos, car: carPos});
  const gKeys: RKey[] = useMemo(() => buildKeys(sp.guide.map((k) => ({t: at(k.at, S), k})), undefined), [sp, S]);
  const sentNow = S.find((s) => t >= s.start - 0.05 && t <= s.end + 0.25);
  const amp = scene.env[Math.min(scene.env.length - 1, Math.max(0, frame))] ?? 0;

  // ---- air resistance switch + drag arrow ----
  const toggleOn = airOff ? 1 - ease.inOutCubic(clamp((t - airOff.t) / 0.4)) : 1;
  const panelShow = drops[0] ? appear(drops[0].t + 0.6) * (ballOut ? out : 1) : 0;
  const speedFrac = clamp(fallFrac) ** 2;
  const dragLen = (0.5 + 2.4 * speedFrac) * (airOff ? 1 - clamp((t - airOff.t) / 0.5) : 1);
  const dragOn = drops[0] && dropIdx === 0 && t > drops[0].t + 1.0 && (!airOff || t < airOff.t + 0.5);
  const tickK = tick ? ease.outBack(clamp((t - tick.t) / 0.5)) * (1 - clamp((t - tick.t - 2.0) / 0.4)) : 0;
  const roadOp = carIn ? clamp((t - carIn.t + 0.6) / 0.6) : 0;
  const grid = useMemo(() => { const pts: number[] = []; for (let i = -60; i <= 100; i += 2) { pts.push(i, 0, -40, i, 0, 40); } for (let j = -40; j <= 40; j += 2) { pts.push(-60, 0, j, 100, 0, j); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return g; }, []);

  return (
    <>
      <CameraRig pos={cam.pos} look={cam.look} fov={cam.fov} />
      <Sky top="#0F1536" horizon="#2C3774" bottom="#1B2250" />
      <fog attach="fog" args={['#2A346F', 60, 260]} />
      <hemisphereLight args={['#DCE6FF', '#6C6A88', 1.25]} />
      <directionalLight position={[-14, 24, 20]} intensity={2.4} color="#FFF1D6" castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-14} shadow-camera-right={14} shadow-camera-top={14} shadow-camera-bottom={-14} shadow-camera-near={1} shadow-camera-far={90} shadow-bias={-0.0006} />

      {/* stage floor + road */}
      <mesh position={[12, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[150, 80]} /><meshStandardMaterial color="#33407E" roughness={1} /></mesh>
      <lineSegments geometry={grid} position={[0, 0.02, 0]}><lineBasicMaterial color="#6C86FF" transparent opacity={0.28} /></lineSegments>
      {roadOp > 0.01 ? (
        <group>
          <mesh position={[14, 0.03, -3]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[90, 6.4]} /><meshBasicMaterial color="#141A45" transparent opacity={roadOp} /></mesh>
          {Array.from({length: 22}, (_, i) => <mesh key={i} position={[-26 + i * 4.2, 0.04, -3]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[2, 0.14]} /><meshBasicMaterial color="#F6F1E7" transparent opacity={roadOp} /></mesh>)}
        </group>
      ) : null}

      <Guide ctx={{t, amp, intent: sentNow?.intent ?? '', pos: sp.guidePlacement.pos, yaw: sp.guidePlacement.yaw, keys: gKeys, camPos: cam.pos, ball: ballPos}} />

      {/* the ball and what surrounds it */}
      <group position={[0, 0, 0]} scale={[out, out, out]}>
        <Ball pos={ballPos} radius={R} spin={spinAngle} detail={detail} />
        <BlobShadow x={0} z={0} height={ballY} radius={0.9} />
        {ballY >= H0 - 0.01 && airOp > 0.01 ? <AirStreams center={ballPos} radius={R} t={t} opacity={airOp * appear(0.4)} dir={1} /> : null}
        {ballY >= H0 - 0.01 ? (
          <>
            <Arrow from={addV(ballPos, [-5.6, 1.3, 0])} to={addV(ballPos, [-1.9, 0.5, 0])} color={PAL.teal} thick={0.07} opacity={texOp * appear(0.9)} />
            <SpinArc center={ballPos} radius={R} t={t} opacity={spinOp * appear(1.4)} />
          </>
        ) : null}
        {ballY >= H0 - 0.01 ? <Arrow from={addV(ballPos, [0, -R - 0.05, 0])} to={addV(ballPos, [0, -2.9, 0])} color={PAL.red} thick={0.08} opacity={appear(1.9)} /> : null}
        {ballY < H0 - 0.01 && dragOn ? <Arrow from={addV(ballPos, [0, R + 0.05, 0])} to={addV(ballPos, [0, R + 0.05 + dragLen, 0])} color="#B28CFF" thick={0.09} opacity={1} /> : null}
        {/* strobe record of equal time steps beside a ruler */}
        <Ruler pos={[2.4, 0, 0]} height={6} opacity={ghostsOf >= 0 ? 0.9 : 0.0} />
        {ghostsOf >= 0 ? [1, 2, 3, 4].map((k) => {
          const d = drops[ghostsOf], D = d.v ?? 2.4;
          const seen = t >= d.t + ((k * 0.2) / Tfall) * D;
          if (!seen) return null;
          const y = H0 - 0.5 * G * (k * 0.2) ** 2;
          return (
            <group key={k}>
              <Dot pos={[2.4, y, 0.05]} r={0.17} color={PAL.amber} />
              <group position={[0, y, 0]}><mesh><sphereGeometry args={[R, 18, 12]} /><meshBasicMaterial color="#E8EAF6" transparent opacity={0.2} depthWrite={false} /></mesh></group>
            </group>
          );
        }) : null}
      </group>

      {/* control panel: air resistance on/off */}
      {panelShow > 0.01 ? (
        <group scale={panelShow}>
          <Part geo={<cylinderGeometry args={[0.07, 0.07, 2.0, 10]} />} color="#5B6089" pos={[-2.3, 1.0, 0.4]} />
          <Toggle pos={[-2.3, 2.3, 0.4]} on={toggleOn} />
          <Label text={toggleOn > 0.5 ? 'air resistance: on' : 'air resistance: off'} pos={[-2.3, 3.15, 0.4]} cam={cam.pos} color={toggleOn > 0.5 ? PAL.green : '#B28CFF'} fontReady={fontReady} size={0.05} />
        </group>
      ) : null}
      {tickK > 0.01 ? <Tick pos={[-2.3, 4.3, 0.4]} scale={0.7 * tickK} /> : null}

      {/* the car and its single-point model */}
      {carIn && carX > -30 ? (
        <>
          <Car pos={carPos} detail={1 - pk} point={pk} />
          <BlobShadow x={carX} z={-3} height={0} radius={1.6 * (1 - pk * 0.8)} />
        </>
      ) : null}
      {carDots.map((p, i) => <Dot key={i} pos={p} r={0.13} color={PAL.amber} opacity={0.95} />)}
      {pk > 0.95 ? <Label text="the car as a point" pos={addV(carPos, [0, 3.0, 0])} cam={cam.pos} color={PAL.amber} fontReady={fontReady} size={0.05} /> : null}
    </>
  );
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export {lerpV};
