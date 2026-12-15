// Reusable cinematic 2D + 3D visual primitives and dynamic keyword-driven STEM/humanities illustrations.
// Built cleanly with pure CSS 3D perspective transforms + frame-driven SVG animation (deterministic per frame, works in Chromium Headless).
import React from 'react';
import {C, FONT_SANS} from '../lib/theme';
import {clamp, ease, prog} from '../lib/anim';

/** A 3D-shaded glowing sphere with animated specular shine and optional tilted orbital rings. */
export const Sphere3D: React.FC<{
  size?: number;
  color?: string;
  accent?: string;
  orbit?: boolean;
  frame: number;
  label?: string;
}> = ({size = 150, color = C.indigo, accent = C.teal, orbit = true, frame, label}) => {
  const spin = (frame * 1.4) % 360;
  const tilt = Math.sin(frame / 28) * 6;
  return (
    <div style={{position: 'relative', width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center', transformStyle: 'preserve-3d'}}>
      {orbit ? (
        <>
          <div
            style={{
              position: 'absolute',
              width: size * 1.38,
              height: size * 1.38,
              borderRadius: '50%',
              border: `3px solid ${accent}66`,
              transform: `rotateX(72deg) rotateY(${18 + tilt}deg) rotateZ(${spin}deg)`,
              boxShadow: `0 0 18px ${accent}33`,
            }}
          >
            <div style={{position: 'absolute', top: -7, left: '50%', width: 14, height: 14, marginLeft: -7, borderRadius: '50%', background: C.amber, boxShadow: `0 0 10px ${C.amber}`}} />
          </div>
          <div
            style={{
              position: 'absolute',
              width: size * 1.24,
              height: size * 1.24,
              borderRadius: '50%',
              border: `2.5px dashed ${color}55`,
              transform: `rotateX(65deg) rotateY(${-32 - tilt}deg) rotateZ(${-spin * 0.8}deg)`,
            }}
          />
        </>
      ) : null}
      <div
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          background: `radial-gradient(circle at 32% 28%, #ffffffcc 0%, ${color} 42%, #0e1330 98%)`,
          boxShadow: `0 22px 44px -10px ${color}66, inset -10px -12px 24px rgba(0,0,0,0.35)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: C.white,
          fontFamily: FONT_SANS,
          fontWeight: 800,
          fontSize: Math.round(size * 0.24),
          letterSpacing: 0.5,
          transform: `translateY(${Math.sin(frame / 22) * 5}px)`,
        }}
      >
        {label}
      </div>
    </div>
  );
};

/** Isometric / rotating 3D glass-and-solid cube to represent models, units, building blocks, or data structures. */
export const Cube3D: React.FC<{
  size?: number;
  color?: string;
  frame: number;
  wireframe?: boolean;
  label?: string;
}> = ({size = 96, color = C.indigo, frame, wireframe = false, label}) => {
  const half = size / 2;
  const rx = -22 + Math.sin(frame / 45) * 6;
  const ry = 32 + frame * 0.65;
  const faceStyle = (transform: string, shade: string): React.CSSProperties => ({
    position: 'absolute',
    inset: 0,
    transform,
    background: wireframe ? `${color}18` : `linear-gradient(135deg, ${color}${shade}, ${color}cc)`,
    border: `2.5px solid ${wireframe ? color : 'rgba(255,255,255,0.65)'}`,
    borderRadius: 10,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: wireframe ? color : C.white,
    fontFamily: FONT_SANS,
    fontWeight: 800,
    fontSize: Math.round(size * 0.28),
    boxShadow: wireframe ? 'none' : 'inset 0 0 18px rgba(255,255,255,0.2)',
    backfaceVisibility: wireframe ? 'visible' : 'hidden',
  });
  return (
    <div style={{width: size, height: size, perspective: 800, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
      <div style={{position: 'relative', width: size, height: size, transformStyle: 'preserve-3d', transform: `rotateX(${rx}deg) rotateY(${ry}deg)`}}>
        <div style={faceStyle(`translateZ(${half}px)`, 'ee')}>{label}</div>
        <div style={faceStyle(`rotateY(180deg) translateZ(${half}px)`, '99')} />
        <div style={faceStyle(`rotateY(90deg) translateZ(${half}px)`, 'bb')} />
        <div style={faceStyle(`rotateY(-90deg) translateZ(${half}px)`, 'aa')} />
        <div style={faceStyle(`rotateX(90deg) translateZ(${half}px)`, 'ff')} />
        <div style={faceStyle(`rotateX(-90deg) translateZ(${half}px)`, '88')} />
      </div>
    </div>
  );
};

/**
 * Dynamic animated 2D+3D SVG+CSS scene illustration driven by text context (title + scenario + beat action).
 * Never chapter-specific: matches universal STEM & classroom concepts cleanly, with an animated 3D geometric fallback.
 */
/** True when SceneIllustration3D has a real subject for this hint (the same keyword groups it draws), so a template can lay out text instead when it has none. */
export const hasIllustration = (hint: string): boolean => {
  const s = hint.toLowerCase();
  return [
    /\b(?:cricket|ball|six|traject|projectile|kick|throw|gravity|fall)/,
    /\b(?:plane|aircraft|glider|flight|fuel|cars?\b|vehicle|bicycle|bus\b|velocity|distance)/,
    /\b(?:leaf|plant|photosynth|chlorophyll|mask|virus)/,
    /\b(?:scale|kilogram|weight|mass|rice\b|family|calor|kcal|elephant|mouse|units?\b|measure)/,
    /\b(?:weather|cloud|rain|forecast|humidity|wind|eclipse|shadow|breath|balloon|air\b|star|sun)/,
    /\b(?:observ|curios|compass|magnif|explor|question|discov|world|method|why\b|how\b)/,
  ].some((r) => r.test(s));
};

export const SceneIllustration3D: React.FC<{
  hint: string;
  frame: number;
  fps: number;
  size?: number;
  primary?: string;
  secondary?: string;
  /** The orbiting sphere + cube drawn when no subject matches the hint says nothing about the lesson, so it is off unless a template asks for it. */
  generic?: boolean;
}> = ({hint, frame, fps, size = 240, primary = C.indigo, secondary = C.teal, generic = false}) => {
  const s = hint.toLowerCase();
  const loop = (frame % (fps * 3)) / (fps * 3);
  const pulse = 0.5 + 0.5 * Math.sin(frame / 10);

  // 1. Projectile / cricket / ball trajectory / motion arc / force push
  if (/\b(?:cricket|ball|six|traject|projectile|kick|throw|gravity|fall)/.test(s)) {
    const t = loop;
    const bx = 26 + t * 188;
    const by = /\b(?:fall|gravity|air resistance)/.test(s) ? 28 + Math.pow(t, 1.5) * 160 : 175 - Math.sin(Math.PI * t) * 125;
    const isFalling = /\b(?:fall|gravity|air resistance)/.test(s);
    return (
      <svg width={size} height={size * 0.8} viewBox="0 0 240 192">
        <defs>
          <radialGradient id="ball3d" cx="35%" cy="30%">
            <stop offset="0%" stopColor="#ff9a8b" />
            <stop offset="55%" stopColor={C.red} />
            <stop offset="100%" stopColor="#6c1410" />
          </radialGradient>
        </defs>
        <line x1={16} y1={178} x2={224} y2={178} stroke={C.green} strokeWidth={6} strokeLinecap="round" opacity={0.45} />
        {isFalling ? (
          <>
            <line x1={120} y1={28} x2={120} y2={168} stroke={primary} strokeWidth={3} strokeDasharray="6 6" opacity={0.5} />
            {/* Air resistance upward wavy lines */}
            {[-26, 26].map((dx, idx) => (
              <path
                key={idx}
                d={`M ${120 + dx} ${by + 30} Q ${120 + dx - 8} ${by + 16} ${120 + dx} ${by + 2}`}
                fill="none"
                stroke={secondary}
                strokeWidth={3.5}
                strokeLinecap="round"
                opacity={0.75}
              />
            ))}
            <circle cx={120} cy={by} r={18} fill="url(#ball3d)" />
          </>
        ) : (
          <>
            <path d="M 26 175 Q 120 -65 214 175" fill="none" stroke={primary} strokeWidth={4} strokeDasharray="7 7" opacity={0.55} />
            <ellipse cx={bx} cy={178} rx={14 * (1 - 0.5 * Math.sin(Math.PI * t))} ry={4} fill="rgba(0,0,0,0.22)" />
            <circle cx={bx} cy={by} r={16} fill="url(#ball3d)" />
          </>
        )}
      </svg>
    );
  }

  // 2. Airplane / flight / fuel / speed / distance
  if (/\b(?:plane|aircraft|glider|flight|fuel|cars?\b|vehicle|bicycle|bus\b|velocity|distance)/.test(s)) {
    const px = 22 + loop * 175;
    const isPlane = /\b(?:plane|aircraft|glider|flight)/.test(s);
    return (
      <svg width={size} height={size * 0.72} viewBox="0 0 240 172">
        <rect x={14} y={136} width={212} height={8} rx={4} fill={`${primary}28`} />
        {isPlane ? (
          <g transform={`translate(${px}, ${64 + Math.sin(frame / 12) * 6})`}>
            <path d="M -26 6 L 24 0 L 34 6 L 24 12 L -26 10 Z" fill={primary} />
            <path d="M -4 4 L -18 -20 L 4 -20 L 14 3 Z" fill={secondary} />
            <path d="M -24 6 L -34 -10 L -22 -10 L -14 5 Z" fill={C.amber} />
            <circle cx={18} cy={5} r={3} fill={C.white} />
          </g>
        ) : (
          <g transform={`translate(${px}, 96)`}>
            <rect x={-34} y={0} width={68} height={28} rx={9} fill={primary} />
            <path d="M -20 0 L -10 -16 L 16 -16 L 26 0 Z" fill={secondary} />
            <circle cx={-18} cy={30} r={9} fill={C.ink} />
            <circle cx={-18} cy={30} r={4} fill={C.white} />
            <circle cx={18} cy={30} r={9} fill={C.ink} />
            <circle cx={18} cy={30} r={4} fill={C.white} />
          </g>
        )}
        <path d={`M 24 148 H ${Math.max(36, px)}`} stroke={C.amber} strokeWidth={5} strokeLinecap="round" />
      </svg>
    );
  }

  // 3. Leaf / photosynthesis / biology / nature / mask / virus / cell / ecosystem
  if (/\b(?:leaf|plant|photosynth|chlorophyll|mask|virus)/.test(s)) {
    return (
      <svg width={size} height={size * 0.8} viewBox="0 0 240 192">
        <defs>
          <linearGradient id="leaf3d" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#4ade80" />
            <stop offset="100%" stopColor={C.teal} />
          </linearGradient>
        </defs>
        {/* Sunlight beams */}
        {[0, 1, 2].map((i) => {
          const beamP = ((frame + i * 16) % 48) / 48;
          return (
            <line
              key={i}
              x1={35 + i * 24}
              y1={14 + beamP * 18}
              x2={72 + i * 24}
              y2={56 + beamP * 18}
              stroke={C.amber}
              strokeWidth={4}
              strokeLinecap="round"
              opacity={1 - beamP}
            />
          );
        })}
        <circle cx={42} cy={34} r={18} fill={C.amber} opacity={0.9} />
        <g transform={`translate(120, 108) rotate(${Math.sin(frame / 20) * 4})`}>
          <path d="M -56 36 C -54 -22 -6 -52 56 -48 C 58 14 14 48 -56 36 Z" fill="url(#leaf3d)" stroke="#0f6d5c" strokeWidth={3} />
          <path d="M -56 36 C -16 6 18 -18 46 -38" stroke="#d9f99d" strokeWidth={4} fill="none" strokeLinecap="round" />
          <path d="M -18 12 L -28 -8 M 4 -4 L -4 -26 M -8 6 L 14 14" stroke="#d9f99d" strokeWidth={2.5} fill="none" strokeLinecap="round" />
        </g>
      </svg>
    );
  }

  // 4. Scale / mass / weight / balance / kilogram / rice / estimate / ratio / force compare
  if (/\b(?:scale|kilogram|weight|mass|rice\b|family|calor|kcal|elephant|mouse|units?\b|measure)/.test(s)) {
    const tilt = Math.sin(frame / 18) * 10;
    return (
      <svg width={size} height={size * 0.8} viewBox="0 0 240 192">
        <polygon points="104,168 136,168 120,126" fill={primary} />
        <rect x={84} y={168} width={72} height={10} rx={5} fill={C.ink} />
        <g transform={`rotate(${tilt} 120 120)`}>
          <rect x={36} y={114} width={168} height={10} rx={5} fill={C.ink} />
          {/* Left pan */}
          <line x1={52} y1={120} x2={42} y2={146} stroke={C.inkSoft} strokeWidth={2.5} />
          <line x1={52} y1={120} x2={62} y2={146} stroke={C.inkSoft} strokeWidth={2.5} />
          <path d="M 32 146 Q 52 162 72 146 Z" fill={secondary} />
          <rect x={42} y={132} width={20} height={14} rx={3} fill={C.amber} />
          {/* Right pan */}
          <line x1={188} y1={120} x2={178} y2={146} stroke={C.inkSoft} strokeWidth={2.5} />
          <line x1={188} y1={120} x2={198} y2={146} stroke={C.inkSoft} strokeWidth={2.5} />
          <path d="M 168 146 Q 188 162 208 146 Z" fill={primary} />
          <circle cx={188} cy={138} r={9} fill={C.teal} />
        </g>
        <circle cx={120} cy={120} r={9} fill={C.amber} stroke={C.white} strokeWidth={2.5} />
        {/* Floating calculation sparkle */}
        <circle cx={120} cy={54} r={24 + pulse * 4} fill={`${secondary}22`} stroke={secondary} strokeWidth={2.5} />
        <text x={120} y={62} textAnchor="middle" fill={C.ink} fontFamily={FONT_SANS} fontWeight={800} fontSize={22}>kg / ≈</text>
      </svg>
    );
  }

  // 5. Weather / cloud / rain / temperature / eclipse / shadow / breath / balloon
  if (/\b(?:weather|cloud|rain|forecast|humidity|wind|eclipse|shadow|breath|balloon|air\b|star|sun)/.test(s)) {
    const isEclipse = /\b(?:eclipse|shadow|star|sun)/.test(s);
    if (isEclipse) {
      const mx = 96 + Math.sin(frame / 30) * 28;
      return (
        <svg width={size} height={size * 0.8} viewBox="0 0 240 192">
          <defs>
            <radialGradient id="sunGlow">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="65%" stopColor={C.amber} />
              <stop offset="100%" stopColor="rgba(242,163,58,0)" />
            </radialGradient>
          </defs>
          <circle cx={120} cy={92} r={66} fill="url(#sunGlow)" opacity={0.45 + 0.25 * pulse} />
          <circle cx={120} cy={92} r={42} fill={C.amber} />
          <circle cx={mx} cy={92} r={34} fill={C.night} stroke={C.indigoSoft} strokeWidth={2} />
        </svg>
      );
    }
    return (
      <svg width={size} height={size * 0.8} viewBox="0 0 240 192">
        <path d="M 68 96 A 26 26 0 0 1 114 78 A 32 32 0 0 1 174 96 A 22 22 0 0 1 168 134 L 74 134 A 22 22 0 0 1 68 96 Z" fill={primary} opacity={0.85} />
        {[0, 1, 2, 3].map((i) => {
          const dropY = ((frame * 2.5 + i * 18) % 44);
          return <line key={i} x1={82 + i * 24} y1={140 + dropY * 0.6} x2={78 + i * 24} y2={152 + dropY * 0.6} stroke={secondary} strokeWidth={4} strokeLinecap="round" opacity={1 - dropY / 44} />;
        })}
      </svg>
    );
  }

  // 6. Exploration / compass / magnifying glass / observation / curiosity / question
  if (/\b(?:observ|curios|compass|magnif|explor|question|discov|world|method|why\b|how\b)/.test(s)) {
    const angle = Math.sin(frame / 20) * 35;
    return (
      <svg width={size} height={size * 0.8} viewBox="0 0 240 192">
        {/* Compass ring */}
        <circle cx={96} cy={96} r={54} fill={`${primary}15`} stroke={primary} strokeWidth={5} />
        <circle cx={96} cy={96} r={40} fill="none" stroke={`${primary}44`} strokeWidth={2} strokeDasharray="4 6" />
        <g transform={`translate(96 96) rotate(${angle})`}>
          <polygon points="0,-32 9,0 -9,0" fill={C.red} />
          <polygon points="0,32 9,0 -9,0" fill={primary} />
          <circle r={6} fill={C.white} stroke={C.ink} strokeWidth={2} />
        </g>
        {/* Magnifying glass */}
        <g transform={`translate(${156 + Math.cos(frame / 22) * 6}, ${102 + Math.sin(frame / 22) * 6})`}>
          <circle cx={0} cy={0} r={30} fill={`${secondary}22`} stroke={secondary} strokeWidth={6} />
          <line x1={21} y1={21} x2={44} y2={44} stroke={C.ink} strokeWidth={9} strokeLinecap="round" />
        </g>
      </svg>
    );
  }

  // 7. Default Cinematic 3D Hybrid: Orbiting sphere + floating glass cube (decoration only; opt-in)
  if (!generic) return null;
  return (
    <div style={{width: size, height: size * 0.8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18, transformStyle: 'preserve-3d'}}>
      <Sphere3D size={Math.round(size * 0.48)} color={primary} accent={secondary} frame={frame} />
      <Cube3D size={Math.round(size * 0.28)} color={secondary} frame={frame} wireframe />
    </div>
  );
};

/** Synchronized sentence/beat live callout ribbon sitting cleanly inside the safe area right above subtitles. */
export const LiveBeatRibbon: React.FC<{
  items: string[];
  activeIdx: number;
  frame: number;
  fps: number;
  dark?: boolean;
}> = ({items, activeIdx, frame, fps, dark = false}) => {
  if (items.length === 0) return null;
  const visible = items.slice(0, 4);
  const shownIdx = clamp(activeIdx, 0, Math.max(0, visible.length - 1));
  return (
    <div
      style={{
        position: 'absolute',
        left: 96,
        top: 822,
        width: 1728,
        height: 54,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        overflow: 'hidden',
      }}
    >
      {visible.map((text, i) => {
        const isOn = i === shownIdx;
        const past = i < shownIdx;
        const p = prog(frame, i * Math.round(fps * 0.12), 10);
        return (
          <div
            key={i}
            style={{
              opacity: p * (isOn ? 1 : past ? 0.72 : 0.42),
              transform: `scale(${isOn ? 1.03 : 0.96})`,
              maxWidth: Math.floor(1640 / Math.max(1, visible.length)) - 12,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              background: isOn
                ? dark
                  ? C.indigo
                  : C.ink
                : dark
                  ? 'rgba(255,255,255,0.12)'
                  : 'rgba(255,255,255,0.82)',
              color: isOn ? C.white : dark ? 'rgba(255,255,255,0.85)' : C.inkSoft,
              border: `2px solid ${isOn ? C.amber : dark ? 'rgba(255,255,255,0.22)' : 'rgba(27,31,59,0.14)'}`,
              borderRadius: 999,
              padding: '7px 18px',
              fontFamily: FONT_SANS,
              fontWeight: isOn ? 800 : 600,
              fontSize: 19,
              whiteSpace: 'nowrap',
              boxShadow: isOn ? '0 8px 20px rgba(27,31,59,0.22)' : 'none',
            }}
          >
            {text}
          </div>
        );
      })}
    </div>
  );
};

