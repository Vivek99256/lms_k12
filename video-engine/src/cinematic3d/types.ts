// Spec v2: a general, validated scene graph. This file is the single source of truth: the validator, the renderer and the prompt that tells the
// model what it may use are all generated from these tables. Nothing here can express code; every field is a name from a list or a bounded number.
export type V3 = [number, number, number];
export type Anchor = {s: number; dt?: number};

export const COLORS = {
  indigo: '#3B4CCA', teal: '#1F9D8F', amber: '#F2A33A', red: '#D6453D', green: '#2E9E5B', white: '#F6F1E7', ink: '#2B2F55',
  sky: '#6FB7FF', wood: '#C9A66B', skin: '#F2B98C', grey: '#9AA0BF', purple: '#8B6FE0', pink: '#F28CB1', gold: '#FFD166',
} as const;
export type ColorName = keyof typeof COLORS;

/** Reusable science props (low-poly). variants are the only look-changes a prop accepts. */
export const PROPS: Record<string, {variants: string[]; about: string}> = {
  cricket_ball: {variants: ['real', 'plain'], about: 'cricket ball; plain = featureless sphere (a model of it)'},
  football: {variants: [], about: 'football'},
  car: {variants: ['full', 'point'], about: 'low-poly car; point = the car reduced to one glowing point'},
  plane: {variants: [], about: 'passenger aircraft'},
  tree: {variants: [], about: 'tree'},
  leaf: {variants: [], about: 'single green leaf with veins'},
  atom: {variants: ['solid', 'plum', 'nuclear', 'shells'], about: 'atom models: solid sphere (Dalton), plum pudding (Thomson), tiny nucleus + distant electrons (Rutherford), shells (Bohr)'},
  planet: {variants: ['earth', 'ringed', 'plain'], about: 'planet'},
  sun: {variants: [], about: 'glowing sun'},
  cloud: {variants: ['white', 'dark', 'rain'], about: 'cloud; rain adds falling drops'},
  flask: {variants: ['empty', 'liquid'], about: 'conical lab flask'},
  magnifier: {variants: [], about: 'magnifying glass'},
  compass: {variants: [], about: 'magnetic compass with needle'},
  thermometer: {variants: [], about: 'thermometer'},
  house: {variants: [], about: 'small house'},
  book: {variants: [], about: 'closed book'},
  clock: {variants: [], about: 'wall clock with moving hands'},
  sack: {variants: [], about: 'sack of grain / rice'},
  drop: {variants: [], about: 'water drop'},
  phone: {variants: [], about: 'smartphone'},
  person: {variants: ['kid', 'adult'], about: 'simple standing person (not the guide)'},
  dam: {variants: [], about: 'dam wall with water behind it'},
  microscope: {variants: [], about: 'school compound microscope'},
  magnet: {variants: [], about: 'U-shaped magnet with two poles'},
  bulb: {variants: [], about: 'glowing electric light bulb'},
  balance: {variants: [], about: 'two-pan weighing balance (mass)'},
  ruler: {variants: [], about: 'measuring ruler with centimetre marks (length)'},
  cell: {variants: ['animal', 'plant'], about: 'biological cell model: animal = round with nucleus and mitochondria, plant = cell wall, nucleus and chloroplasts'},
};
export const SHAPES = ['sphere', 'cube', 'cylinder', 'cone', 'torus', 'disc', 'capsule', 'pyramid'] as const;
export const ENVS: Record<string, string> = {
  daylight: 'outdoor sunny field with sky (real-world, sport, nature scenes)',
  studio: 'clean warm paper-colour studio floor with soft light (everyday objects, analogies)',
  lab: 'indigo laboratory stage with a faint grid (experiments, demonstrations)',
  blueprint: 'dark blue grid world (abstract models, diagrams, equations)',
  night: 'dark starry sky (space, long-term change, big ideas)',
};
export const ANGLES = ['front', 'three_quarter', 'left', 'right', 'top', 'low', 'high'] as const;
export const DISTS = ['close', 'medium', 'wide'] as const;
export const MOVES = ['ease', 'cut', 'orbit'] as const;
export const POSES = ['idle', 'explain', 'point', 'present', 'think', 'wave', 'cheer', 'shrug', 'nod', 'surprised', 'lean_in', 'count'] as const;
export const LOOKS = ['camera', 'object', 'forward', 'down'] as const;
export const EMOTES = ['neutral', 'happy', 'wonder', 'think', 'surprised', 'worried', 'proud'] as const;
export const SLOTS = ['left', 'right', 'center', 'off'] as const;
export const ACTIONS = ['show', 'hide', 'move', 'spin', 'pulse', 'color', 'scale', 'highlight', 'bounce', 'shake', 'start'] as const;
export const TRANSITIONS = ['fade', 'iris', 'wipe'] as const;
export const LAYOUTS = ['row', 'ring', 'stack'] as const;
export const CHARTS = ['curve', 'bars', 'band'] as const;

/** Simulations compute REAL physics/maths per frame. params: name -> [min, max, default]. */
export const SIMS: Record<string, {about: string; params: Record<string, [number, number, number]>}> = {
  projectile: {about: 'a ball thrown/hit at speed and angle under gravity; optional air drag; drag2 >= 0 draws a second ball with different drag for comparison', params: {speed: [10, 40, 28], angle: [15, 70, 38], drag: [0, 1, 0], drag2: [-1, 1, -1], slow: [0.3, 1, 0.6]}},
  fall: {about: 'an object dropped from a height with equal-time strobe marks; drag 0 = free fall, 1 = strong air resistance', params: {height: [2, 8, 4.5], drag: [0, 1, 0], slow: [0.3, 1, 0.45]}},
  pendulum: {about: 'a swinging pendulum (period depends on length)', params: {length: [1, 6, 3], amp: [10, 60, 35]}},
  orbit: {about: 'a body orbiting a centre along a ring', params: {radius: [2, 10, 5], period: [3, 20, 8]}},
  ensemble: {about: 'a real chaotic system (Lorenz) started n times from almost the same point: paths stay together, then diverge (uncertainty grows)', params: {n: [3, 10, 7], spread: [0.0001, 0.1, 0.01], speed: [0.5, 3, 1.2]}},
};

export type Item = {prop?: string; shape?: string; variant?: string; label?: string; color?: ColorName; at?: Anchor};
export type Obj = {
  id: string; type: 'prop' | 'shape' | 'arrow' | 'array' | 'chart' | 'sim';
  pos?: V3; size?: number; color?: ColorName; opacity?: number; label?: string; show?: Anchor; hide?: Anchor;
  prop?: string; variant?: string; shape?: string; from?: V3; to?: V3;
  layout?: string; items?: Item[]; spacing?: number; connectors?: boolean;
  chart?: string; series?: number[][]; seriesColors?: ColorName[]; xLabel?: string; yLabel?: string;
  sim?: string; params?: Record<string, number>; body?: string;
};
export type Ev = {at: Anchor; target: string; do: string; to?: V3; value?: number; dur?: number; color?: ColorName};
export type CamKey = {at: Anchor; focus: string[]; angle: string; dist: string; move?: string; fov?: number};
export type GuideKey = {at: Anchor; pose: string; look?: string; lookAt?: string; target?: string; emote?: string; slot?: string};
export type Cover = {concept: string; objects: string[]; at: Anchor};
export type SceneSpec2 = {version: 2; idea: string; env: string; transition: string; objects: Obj[]; camera: CamKey[]; guide: GuideKey[]; events: Ev[]; covers: Cover[]};

export const LIMITS = {objects: 26, camera: 16, guide: 24, events: 90, labels: 9, labelChars: 28, ideaChars: 160, items: 8, seriesPts: 24, series: 4, x: 16, yMax: 12, zMin: -10, zMax: 6};
