// Module "projectile_model": a real six, then the same shot stripped down to the model a physicist would use (ball, launch speed and angle, gravity).
// The ball follows real projectile motion (x = v cos(a) t, y = y0 + v sin(a) t - g t^2 / 2); the slow-motion factor only stretches time.
import React, {useMemo} from 'react';
import type {V3} from '../spec/types';
import type {SceneData} from '../lib/manifest';
import {at} from '../lib/manifest';
import {clamp, ease, lerp} from '../lib/anim';
import {Arrow, BlobShadow, CameraRig, Label, PAL, Sky, addV, distV, lerpV, mixHex, mulV} from '../three/common';
import {Guide, buildKeys, type RKey} from '../three/Guide';
import {AirStreams, Ball, Dot, Field, SpinArc, Stands} from '../three/props';
import {cameraAt, resolveCamera} from '../three/shots';

const G = 9.81, DEG = Math.PI / 180, X0 = 0.75, Y0 = 0.95, BALL_R = 0.11;

export const ProjectileModel: React.FC<{scene: SceneData; frame: number; fps: number; fontReady: boolean}> = ({scene, frame, fps, fontReady}) => {
  const t = frame / fps;
  const sp = scene.spec, S = scene.sentences;
  const P = {speed: 28, angle: 38, rope: 68, flightSeconds: 5.8, ...sp.params};
  const ev = (k: string) => { const e = sp.events.find((x) => x.kind === k); return e ? {t: at(e.at, S), v: e.value} : undefined; };
  const E = {hit: ev('hit'), freeze: ev('replay_freeze'), morph: ev('model_morph'), showC: ev('show_complexity'), hideC: ev('hide_complexity'), forces: ev('show_forces'), angle: ev('show_angle'), spot: ev('spotlight_ball'), loop: ev('loop_model')};

  // ---- physics ----
  const th = P.angle * DEG, vx = P.speed * Math.cos(th), vy = P.speed * Math.sin(th);
  const Tfl = (vy + Math.sqrt(vy * vy + 2 * G * Y0)) / G;
  const fs = P.flightSeconds;
  const pathAt = (u: number): V3 => { const tr = (clamp(u, 0, fs) / fs) * Tfl; return [X0 + vx * tr, Math.max(BALL_R, Y0 + vy * tr - 0.5 * G * tr * tr), 0]; };
  const velAt = (u: number): V3 => { const tr = (clamp(u, 0, fs) / fs) * Tfl; return [vx, vy - G * tr, 0]; };
  const hitT = E.hit?.t ?? 3;
  const cyc = fs + 1.4;

  type BS = {pos: V3; vis: boolean; u: number; mode: string};
  const ball: BS = (() => {
    if (E.loop && t >= E.loop.t) {
      const uu = (t - E.loop.t) % cyc;
      return {pos: pathAt(uu), vis: uu < fs + 0.25, u: uu, mode: 'loop'};
    }
    if (E.freeze && t >= E.freeze.t) { const f = E.freeze.v ?? 0.5; return {pos: pathAt(f * fs), vis: true, u: f * fs, mode: 'freeze'}; }
    if (t < hitT - 0.8) return {pos: [16, 1.9, 0], vis: false, u: 0, mode: 'hidden'};
    if (t < hitT) {
      const a = (t - (hitT - 0.8)) / 0.8;
      const pos: V3 = a < 0.65 ? lerpV([16, 1.9, 0], [5.2, 0.14, 0], a / 0.65) : lerpV([5.2, 0.14, 0], [X0, Y0, 0], ease.outQuad((a - 0.65) / 0.35));
      return {pos, vis: true, u: 0, mode: 'delivery'};
    }
    const u = t - hitT;
    return {pos: pathAt(u), vis: u < fs + 0.3, u, mode: 'flight'};
  })();

  // ---- model look: m 0 = real match, 1 = blueprint ----
  const m = E.morph ? ease.inOutCubic(clamp((t - E.morph.t) / (E.morph.v ?? 2.5))) : 0;

  // ---- camera ----
  const guideBase: V3 = sp.guidePlacement.pos;
  const camKeys = useMemo(() => resolveCamera(sp.camera, S), [sp, S]);
  const cam = cameraAt(camKeys, t, {ball: ball.pos, guide: guideBase, car: guideBase});
  const dBall = distV(cam.pos, ball.pos);
  const vs = clamp((dBall * 0.0105) / BALL_R, 1, 12);
  // declutter: the launch-angle overlay is only useful while the camera can see the whole arc
  const far = clamp((distV(cam.pos, [X0, Y0, 0]) - 12) / 14);

  // ---- guide ----
  const gKeys: RKey[] = useMemo(() => buildKeys(sp.guide.map((k) => ({t: at(k.at, S), k})), hitT), [sp, S, hitT]);
  const sentNow = S.find((s) => t >= s.start - 0.05 && t <= s.end + 0.25);
  const amp = scene.env[Math.min(scene.env.length - 1, Math.max(0, frame))] ?? 0;

  // ---- trail dots ----
  const trail: V3[] = [];
  const preFreeze = !E.freeze || t < E.freeze.t;
  if (ball.mode === 'flight' && preFreeze) for (let u = 0.1; u <= Math.min(ball.u, fs); u += 0.1) trail.push(pathAt(u));
  if (ball.mode === 'loop') {
    const prog = E.loop && t - E.loop.t < fs ? ball.u : fs;
    for (let u = 0.1; u <= prog; u += 0.1) trail.push(pathAt(u));
  }

  // ---- complexity layer around the frozen ball ----
  const Bz = E.freeze ? pathAt((E.freeze.v ?? 0.5) * fs) : ball.pos;
  const Vz = E.freeze ? velAt((E.freeze.v ?? 0.5) * fs) : [vx, 0, 0] as V3;
  const vl = Math.hypot(Vz[0], Vz[1]) || 1;
  const cOn = (i: number) => (E.showC ? clamp((t - E.showC.t - 0.32 * i) / 0.3) : 0) * (E.hideC ? 1 - clamp((t - E.hideC.t) / 0.5) : 1);
  const frozenNow = ball.mode === 'freeze';

  // ---- model layer: forces + angle + spotlight ----
  const fOn = E.forces ? clamp((t - E.forces.t) / 0.5) : 0;
  const aOn = (E.angle ? clamp((t - E.angle.t) / 0.6) : 0) * far;
  const sOn = E.spot ? clamp((t - E.spot.t) / 0.5) : 0;
  const vNow = velAt(ball.u);
  const vlen = Math.hypot(vNow[0], vNow[1]) || 1;
  const modelBall = ball.mode === 'loop' && ball.vis;

  const flash = clamp(1 - Math.abs(t - hitT - 0.03) / 0.1);
  // in the wide blueprint shots the guide is drawn larger than life so the pointing and expressions stay readable
  const guideScale = 1 + m * (clamp(distV(cam.pos, guideBase) / 13, 1, 2.6) - 1);
  const detail = 1 - clamp((m - 0.1) / 0.5); // seam fades as the picture simplifies
  const skyTop = mixHex('#2C74DC', '#0A1238', m), horizon = mixHex('#FFD9A0', '#1B2A66', m), fog = mixHex('#F1DDB6', '#16204F', m);

  return (
    <>
      <CameraRig pos={cam.pos} look={cam.look} fov={cam.fov} />
      <fog attach="fog" args={[fog, 160, 620]} />
      <Sky top={skyTop} horizon={horizon} bottom={fog} />
      <hemisphereLight args={[mixHex('#CFE3FF', '#7F95FF', m), mixHex('#4C7A3A', '#1B2A66', m), 1.15]} />
      <directionalLight position={[-26, 46, 36]} intensity={2.6} color={mixHex('#FFE2B0', '#DDE6FF', m)} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-14} shadow-camera-right={14} shadow-camera-top={14} shadow-camera-bottom={-14} shadow-camera-near={1} shadow-camera-far={140} shadow-bias={-0.0006} />

      <Field rope={P.rope} m={m} />
      <Stands rope={P.rope} m={m} />
      <mesh position={[P.rope, 4.5, 0]}><cylinderGeometry args={[0.07, 0.07, 9, 8]} /><meshBasicMaterial color="#FFFFFF" transparent opacity={0.5 + 0.3 * m} /></mesh>

      <Guide scale={guideScale} ctx={{t, amp, intent: sentNow?.intent ?? '', pos: guideBase, yaw: sp.guidePlacement.yaw, keys: gKeys, camPos: cam.pos, ball: ball.pos, hitT}} />

      {flash > 0.01 ? <mesh position={[X0 + 0.25, Y0, 0]} scale={0.22 + (1 - flash) * 0.5}><sphereGeometry args={[1, 16, 12]} /><meshBasicMaterial color="#FFFFFF" transparent opacity={flash * 0.8} depthWrite={false} /></mesh> : null}
      {ball.vis ? (
        <>
          <Ball pos={ball.pos} radius={BALL_R} visScale={vs} spin={-t * 9} detail={detail} glow={modelBall ? 0.6 : ball.mode === 'flight' ? 0.45 : 0} />
          <BlobShadow x={ball.pos[0]} z={0} height={ball.pos[1]} radius={0.45 * Math.min(vs, 4)} />
        </>
      ) : null}
      {trail.map((p, i) => <Dot key={i} pos={p} r={Math.max(0.06, distV(cam.pos, p) * 0.0045)} color={m > 0.5 ? PAL.amber : '#FFFFFF'} opacity={0.9} />)}

      {/* "the real world is complex": every influence on the ball, one at a time */}
      {frozenNow && cOn(0) > 0.01 ? (
        <>
          <AirStreams center={Bz} radius={0.55} t={t} opacity={cOn(0)} dir={-1} />
          <Arrow from={Bz} to={addV(Bz, [(-Vz[0] / vl) * 3.6, (-Vz[1] / vl) * 3.6, 0])} color="#9FD8FF" thick={0.07} opacity={cOn(0)} />
          <Arrow from={addV(Bz, [6.2, 3.6, 0])} to={addV(Bz, [1.3, 0.7, 0])} color={PAL.teal} thick={0.07} opacity={cOn(1)} />
          <SpinArc center={Bz} radius={0.5} t={t} opacity={cOn(2)} />
          <Arrow from={addV(Bz, [0, -0.5, 0])} to={addV(Bz, [0, -3.8, 0])} color={PAL.red} thick={0.08} opacity={cOn(3)} />
          <Label text="air resistance" pos={addV(Bz, [(-Vz[0] / vl) * 4.6, (-Vz[1] / vl) * 4.6 + 0.9, 0])} cam={cam.pos} color="#9FD8FF" opacity={cOn(0)} fontReady={fontReady} />
          <Label text="wind" pos={addV(Bz, [6.6, 4.4, 0])} cam={cam.pos} color={PAL.teal} opacity={cOn(1)} fontReady={fontReady} />
          <Label text="spin" pos={addV(Bz, [0, 1.9, 0])} cam={cam.pos} color={PAL.amber} opacity={cOn(2)} fontReady={fontReady} />
          <Label text="gravity" pos={addV(Bz, [0, -4.6, 0])} cam={cam.pos} color={PAL.red} opacity={cOn(3)} fontReady={fontReady} />
        </>
      ) : null}

      {/* the model: launch angle, velocity and gravity on the moving ball */}
      {aOn > 0.01 ? (
        <group>
          <mesh position={[X0, Y0, 0]}><torusGeometry args={[5.5, 0.07, 8, 48, th * aOn]} /><meshBasicMaterial color={PAL.amber} /></mesh>
          <mesh position={[X0 + 3, Y0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.04, 0.04, 6.5, 6]} /><meshBasicMaterial color="#C7D2FE" transparent opacity={0.8 * aOn} /></mesh>
          <Label text="launch angle" pos={[X0 + 8.8, Y0 + 2.2, 0]} cam={cam.pos} color={PAL.amber} opacity={aOn} fontReady={fontReady} size={0.045} />
        </group>
      ) : null}
      {modelBall && fOn > 0.01 ? (
        <>
          <Arrow from={ball.pos} to={addV(ball.pos, mulV([vNow[0] / vlen, vNow[1] / vlen, 0], 4.4 * fOn))} color="#FFD166" thick={0.1} opacity={fOn} />
          <Arrow from={ball.pos} to={addV(ball.pos, [0, -4.4 * fOn, 0])} color={PAL.red} thick={0.1} opacity={fOn} />
        </>
      ) : null}
      {sOn > 0.01 && modelBall ? (
        <>
          <Label text="ball" pos={addV(ball.pos, [0, 2.4, 0])} cam={cam.pos} color={PAL.amber} opacity={sOn} fontReady={fontReady} size={0.045} />
          <Label text="gravity" pos={addV(ball.pos, [0, -5.6, 0])} cam={cam.pos} color={PAL.red} opacity={sOn} fontReady={fontReady} size={0.045} />
        </>
      ) : null}
      {sOn > 0.01 ? <Label text="boundary" pos={[P.rope, 10.5, 0]} cam={cam.pos} color="#FFFFFF" opacity={sOn} fontReady={fontReady} size={0.045} /> : null}
    </>
  );
};
export {lerp};
