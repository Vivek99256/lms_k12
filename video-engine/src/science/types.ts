// "Cinematic science" style (isolated, feature-flagged): a scene is a list of SHOTS, each a small 3D set with apparatus, media, processes,
// camera keys and a few labels. A spec is DATA only: every name must come from the tables below (validate.ts checks it), so the same
// components serve any chapter; nothing here names a chapter or a scene.
export type V3 = [number, number, number];

/** A moment in the narration: sentence s (1-based), optionally the first spoken word w (prefix match) of that sentence, plus dt seconds. */
export type Anchor = {s: number; w?: string; dt?: number};

/** Liquids and what is in them. scatter = how strongly the medium scatters a light beam (0 = invisible path). */
export const MEDIA = {
  water: {about: 'clear water', color: '#CFE6F2', turbidity: 0.02, scatter: 0, particles: null},
  salt_solution: {about: 'a true solution: dissolved particles too small to see, nothing settles', color: '#D5EAF3', turbidity: 0.03, scatter: 0, particles: null},
  chalk_suspension: {about: 'chalk powder in water: particles that slowly settle', color: '#E6E4DC', turbidity: 0.34, scatter: 1, particles: {kind: 'suspended', color: '#FFFFFF', size: 0.0042, count: 2600, settle: 0.0015}},
  milk_colloid: {about: 'a few drops of milk in water: fine fat drops that stay spread', color: '#D9E3EF', turbidity: 0.24, scatter: 0.65, particles: {kind: 'colloid', color: '#FFF6E2', size: 0.0026, count: 3200, settle: 0}},
  muddy_water: {about: 'muddy water: a suspension of soil particles of many sizes', color: '#7A5634', turbidity: 0.7, scatter: 0.9, particles: {kind: 'suspended', color: '#E0B98A', size: 0.0055, count: 1800, settle: 0.002}},
  cloudy_filtrate: {about: 'filtered muddy water that is still cloudy: only the tiniest particles', color: '#B8A383', turbidity: 0.45, scatter: 0.6, particles: {kind: 'colloid', color: '#E0C8A8', size: 0.003, count: 1400, settle: 0}},
  blood: {about: 'whole blood', color: '#6A0E13', turbidity: 0.95, scatter: 0.4, particles: null},
  sugar_solution: {about: 'sugar dissolved in water: clear and uniform', color: '#D8ECF2', turbidity: 0.04, scatter: 0, particles: null},
  sand_water: {about: 'sand stirred into water: grains sink fast and pile at the bottom', color: '#CFE2EA', turbidity: 0.06, scatter: 0.2, particles: {kind: 'suspended', color: '#C9A66B', size: 0.011, count: 420, settle: 0.09}},
  copper_sulfate: {about: 'copper sulfate solution: clear blue', color: '#2C7FD4', turbidity: 0.3, scatter: 0, particles: null},
  acetone_water: {about: 'acetone mixed with water: a clear, uniform liquid', color: '#DCEBF3', turbidity: 0.04, scatter: 0, particles: null},
  mustard_oil: {about: 'mustard oil: clear yellow', color: '#D7A91E', turbidity: 0.42, scatter: 0, particles: null},
  oil_water_mixed: {about: 'oil shaken with water: cloudy droplets that soon separate', color: '#E2CB7A', turbidity: 0.6, scatter: 0.3, particles: null},
  pesticide_concentrate: {about: 'liquid pesticide concentrate: green', color: '#3E9E3A', turbidity: 0.55, scatter: 0, particles: null},
  dilute_spray: {about: 'one percent pesticide in water: pale green', color: '#BFE3B4', turbidity: 0.12, scatter: 0, particles: null},
  cloudy_water: {about: 'muddy water that stays cloudy: very fine particles that do not sink on their own', color: '#A68C66', turbidity: 0.55, scatter: 0.7, particles: {kind: 'colloid', color: '#D9BE95', size: 0.0035, count: 1800, settle: 0}},
  crude_oil: {about: 'crude oil: dark, almost black', color: '#1C140C', turbidity: 0.97, scatter: 0, particles: null},
} as const;
export type MediumName = keyof typeof MEDIA;

/** A liquid column in a vessel can be split into layers (bottom first). frac = share of the liquid height. */
export type Layer = {color: string; frac: number; turbidity?: number; label?: string};

export const APPARATUS = {
  beaker: 'glass beaker (100 mL style) with pour spout; holds a medium or layers',
  tumbler: 'plain glass tumbler; holds a medium',
  test_tube: 'glass test tube; holds a medium or layers',
  laser: 'laser pointer held in a clamp stand; `on` switches the beam',
  screen: 'small white card that catches the laser spot',
  filter_funnel: 'glass funnel with a folded filter paper cone on a stand, dripping into a beaker below',
  centrifuge: 'bench centrifuge with an open lid and a swing-bucket rotor holding 4 tubes; driven by `spin` events',
  tube_rack: 'plastic rack for test tubes',
  bench: 'laboratory bench top',
  measuring_cylinder: 'graduated measuring cylinder; holds a medium',
  conical_flask: 'conical (Erlenmeyer) flask; holds a medium',
  spoon: 'steel spoon that tips grains into a vessel (driven by `pour`)',
  dropper: 'glass dropper with a rubber bulb (driven by `dose`)',
  burner: 'spirit/Bunsen burner; `on` lights the flame',
  tripod: 'tripod stand with wire gauze on top',
  ice_bath: 'shallow glass trough of ice and water a vessel can stand in',
  cork_mat: 'cork mat a hot vessel can stand on',
  bottle: 'labelled container (props.text, props.color); e.g. a talc tin',
  spray_bottle: 'farm pump sprayer tank',
  trophy: 'brass trophy cup (shiny alloy)',
  gas_cylinder: 'steel gas cylinder (props.color) with a valve',
  crystal_dish: 'watch glass with a few crystals (props.color, props.shape cube|prism, props.size)',
  distillation_setup: 'flask over a burner, thermometer, condenser with cooling water and a receiving flask (driven by `distil`)',
  fractionating_tower: 'tall cut-away fractionating column with trays, furnace and outlet pipes (driven by `fractionate`)',
  chromatography: 'paper strip with an ink spot hanging in a jar of solvent (driven by `chromatograph`)',
  separating_funnel: 'separating funnel on a stand with a stopcock, two liquid layers and a beaker below (driven by `drain`)',
  sublimation_setup: 'china dish on a tripod over a burner, covered by an inverted funnel with a cotton plug (driven by `sublime`)',
} as const;
export type ApparatusName = keyof typeof APPARATUS;

export const ENVS = {
  dark_lab: 'darkened laboratory: almost no ambient light, a soft key light on the bench (light-beam demonstrations)',
  lab: 'bright clean laboratory with a bench and shelves',
  micro: 'particle-scale view inside a liquid: deep blue, soft depth haze',
  forest: 'dense trees with sunlight streaming through gaps in the leaves; dust in the air',
  playground: 'school playground on a sunny morning',
  farm: 'rice field in the morning with a bund path in the foreground (1 = 1 m)',
  refinery: 'petroleum refinery at dusk: tanks, pipes and a tall column (1 = 1 m)',
} as const;
export type EnvName = keyof typeof ENVS;

/** Processes a shot can run. Each is a deterministic function of time (same frame = same picture). */
export const PROCESSES = {
  beam: 'a light beam from a laser through every vessel in its path; the path glows in proportion to the medium scatter and particles in it sparkle',
  drip: 'drops falling from a funnel tip into the vessel below',
  spin: 'centrifuge rotor: speed ramps up/down; swing buckets rise to horizontal as speed grows; particles in the tubes move outward and settle',
  separate_layers: 'a vessel whose mixed medium separates into its layers over a time span',
  micro_scatter: 'particle-scale view of a beam passing through suspended particles: particles in the beam light up and re-emit light sideways',
  micro_emulsion: 'particle-scale view of drops of one liquid (dispersed phase) spread through another (dispersion medium)',
  micro_settle: 'particle-scale view of a rotating tube: heavier particles drift outward and pile at the tube bottom',
  sunbeams: 'light shafts through gaps in a canopy, with motes glowing only inside the shafts',
  pair_spin: 'two children holding hands spin around a point and lean outward',
  pour: 'a spoon tips grains into a vessel: they dissolve (mode dissolve), sink and pile (mode settle) or dissolve then pile once the liquid is full (mode saturate)',
  stir: 'a glass rod stirs a vessel',
  tint: 'a vessel liquid changes colour and cloudiness (params color, turbidity)',
  fill_level: 'a vessel liquid level moves from fill0 to fill1',
  crystallize: 'crystals grow on the bottom of a vessel: many small (params count, size) or few large',
  dose: 'drops fall from a dropper into a vessel',
  distil: 'distillation: flame, boiling, vapour along the condenser, drops collect in the receiver',
  fractionate: 'crude oil vapour rises in a column; fractions condense on trays at different heights and leave by side pipes',
  chromatograph: 'solvent climbs a paper strip and carries ink components to different heights',
  drain: 'separating funnel stopcock opens, the lower layer drains into the beaker, then closes',
  sublime: 'heated camphor turns to vapour and deposits as crystals on the cool funnel wall; sand stays in the dish',
  clear: 'fine particles in a vessel clump and sink: the liquid clears and a sediment layer grows',
  micro_dissolve: 'particle view: a crystal breaks up into molecules that spread evenly among water molecules',
  micro_lattice: 'particle view: free particles join one by one into a regular crystal lattice',
  micro_gas: 'particle view: two gases start apart and mix evenly',
  micro_coagulate: 'particle view: tiny particles stick into heavy clumps that sink',
} as const;
export type ProcessName = keyof typeof PROCESSES;

export type SObj = {
  id: string;
  kind: ApparatusName | 'kid';
  pos: V3;
  rotY?: number;
  size?: number;
  medium?: MediumName;
  layers?: Layer[];
  fill?: number; // 0..1 of the vessel height
  label?: string;
  labelAt?: Anchor;
  labelUntil?: Anchor;
  show?: Anchor;
  hide?: Anchor;
  /** laser: when the beam switches on (and off) */
  on?: Anchor;
  off?: Anchor;
  /** kid: look */
  look?: {shirt: string; shorts: string; skin: string; hair: string; hairStyle: 'short' | 'bun' | 'pony'};
  /** apparatus-specific settings (label text, colours, crystal shape...) */
  props?: Record<string, number | string | boolean>;
};

export type SProcess = {
  process: ProcessName;
  /** objects it acts on (laser + vessels for beam, centrifuge for spin, the two kids for pair_spin, ...) */
  targets?: string[];
  from: Anchor;
  to?: Anchor;
  params?: Record<string, number | string | boolean>;
};

/** Camera key: where the camera is and what it looks at. Between keys the camera eases; `hold` keeps a slow drift so no frame is frozen. */
export type CamKey = {at: Anchor; pos: V3; look: V3; fov?: number; ease?: 'smooth' | 'cut'; dur?: number};

export type SLabel = {
  text: string;
  at: Anchor;
  until?: Anchor;
  /** 3D point the label points at (projected with the camera), or a screen slot */
  anchor?: V3;
  slot?: 'top' | 'top_left' | 'top_right';
  tone?: 'name' | 'term' | 'safety';
};

export type Shot = {
  id: string;
  start: Anchor;
  env: EnvName;
  transition?: 'cut' | 'fade' | 'dive';
  objects: SObj[];
  processes: SProcess[];
  camera: CamKey[];
  labels?: SLabel[];
  /** micro shots: parameters of the particle-scale world */
  micro?: Record<string, number | string>;
  /** a 2D panel beside the 3D picture: worked equations, a graph, a quiz, a sort or a size scale */
  board?: Board;
};

export type BoardItem = {text: string; at: Anchor; tone?: 'plain' | 'term' | 'answer' | 'muted'; big?: boolean};
export type Board = {
  kind: 'list' | 'equation' | 'quiz' | 'sort' | 'graph' | 'scale';
  side?: 'right' | 'left';
  title?: string;
  at?: Anchor;
  until?: Anchor;
  /** list / equation rows */
  items?: BoardItem[];
  /** quiz */
  question?: string;
  options?: string[];
  optionsAt?: Anchor;
  answer?: number;
  revealAt?: Anchor;
  /** sort */
  columns?: {title: string; items: BoardItem[]}[];
  /** graph */
  axes?: {x: string; y: string; xMax: number; yMax: number; xStep: number; yStep: number};
  series?: {points: [number, number][]; label?: string; from: Anchor; to?: Anchor}[];
  marks?: {x: number; y: number; text: string; at: Anchor}[];
  /** scale: bands on a log ruler of particle size in nanometres */
  bands?: {from: number; to: number; text: string; color: string; at: Anchor}[];
};

export type ScienceSpec = {version: 1; scene: string; shots: Shot[]};

export const LIMITS = {shots: 8, objectsPerShot: 14, labelsPerShot: 5, labelChars: 40, cameraKeys: 10, processes: 6};
