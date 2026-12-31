// Modelo del maniquí: esqueleto 3D con cinemática directa (FK) y proyección ortográfica.
// Unidades: 1 = altura total de un adulto con altura 1.0. Ángulos en radianes.
// Espacio de vista: x a la derecha, y hacia abajo, z hacia dentro de la pantalla
// (z menor = más cerca de la cámara). El maniquí mira hacia -Z (hacia la cámara) por defecto.

export type PresetId = "hombre" | "mujer" | "nino";

export type BoneId =
  | "pelvis" | "spine" | "chest" | "neck" | "head"
  | "clavL" | "upperArmL" | "forearmL" | "handL"
  | "clavR" | "upperArmR" | "forearmR" | "handR"
  | "hipL" | "thighL" | "shinL" | "footL"
  | "hipR" | "thighR" | "shinR" | "footR";

export type SizeGroup =
  | "head" | "neck" | "torso" | "upperArm" | "forearm" | "hand" | "thigh" | "shin" | "foot";

/** Grupo visual: entre grupos distintos se dibuja contorno interior. */
export type PartGroup = "torso" | "head" | "armL" | "armR" | "legL" | "legR" | "bust" | "glutes";

export const SIZE_GROUPS: { id: SizeGroup; label: string }[] = [
  { id: "head", label: "Cabeza" },
  { id: "neck", label: "Cuello" },
  { id: "torso", label: "Torso" },
  { id: "upperArm", label: "Brazo" },
  { id: "forearm", label: "Antebrazo" },
  { id: "hand", label: "Mano" },
  { id: "thigh", label: "Muslo" },
  { id: "shin", label: "Pierna" },
  { id: "foot", label: "Pie" },
];

type BoneDef = {
  id: BoneId;
  label: string;
  parent: BoneId | null; // null = raíz (pelvis)
  group: SizeGroup | "shoulder" | "hip";
  part: PartGroup;
  visible: boolean;
  draggable: boolean;
  joystick?: BoneId; // al arrastrar esta articulación se controla este hueso como un joystick
  controls?: BoneId; // hueso que gira la articulación situada al final de este hueso (por defecto, él mismo)
  handle?: string; // nombre de la articulación situada al final de este hueso
  inset?: boolean; // la cápsula no sobresale de sus articulaciones (cabeza)
  depth?: number; // profundidad relativa de la sección (1 = redonda)
  restWorldDeg: number; // ángulo en el plano frontal en la pose por defecto
  restSwingDeg?: number; // giro hacia delante (+) / atrás (-) en la pose por defecto
};

export const BONES: BoneDef[] = [
  { id: "spine", label: "Abdomen", handle: "Cintura", parent: null, group: "torso", part: "torso", visible: true, draggable: true, depth: 0.8, restWorldDeg: -90 },
  { id: "chest", label: "Pecho", handle: "Base del cuello", parent: "spine", group: "torso", part: "torso", visible: true, draggable: true, depth: 0.72, restWorldDeg: -90 },
  { id: "neck", label: "Cuello", handle: "Cuello", parent: "chest", group: "neck", part: "torso", visible: true, draggable: true, restWorldDeg: -90 },
  { id: "head", label: "Cabeza", handle: "Cabeza", parent: "neck", group: "head", part: "head", visible: true, draggable: true, inset: true, restWorldDeg: -90 },

  { id: "clavL", label: "Hombro izq.", handle: "Hombro izq.", parent: "chest", group: "shoulder", part: "armL", visible: false, draggable: true, joystick: "upperArmL", restWorldDeg: 180 },
  { id: "upperArmL", label: "Brazo izq.", handle: "Codo izq.", controls: "forearmL", parent: "clavL", group: "upperArm", part: "armL", visible: true, draggable: true, restWorldDeg: 102 },
  { id: "forearmL", label: "Antebrazo izq.", handle: "Muñeca izq.", controls: "handL", parent: "upperArmL", group: "forearm", part: "armL", visible: true, draggable: true, restWorldDeg: 96, restSwingDeg: 8 },
  { id: "handL", label: "Mano izq.", parent: "forearmL", group: "hand", part: "armL", visible: true, draggable: false, restWorldDeg: 93 },

  { id: "clavR", label: "Hombro der.", handle: "Hombro der.", parent: "chest", group: "shoulder", part: "armR", visible: false, draggable: true, joystick: "upperArmR", restWorldDeg: 0 },
  { id: "upperArmR", label: "Brazo der.", handle: "Codo der.", controls: "forearmR", parent: "clavR", group: "upperArm", part: "armR", visible: true, draggable: true, restWorldDeg: 78 },
  { id: "forearmR", label: "Antebrazo der.", handle: "Muñeca der.", controls: "handR", parent: "upperArmR", group: "forearm", part: "armR", visible: true, draggable: true, restWorldDeg: 84, restSwingDeg: 8 },
  { id: "handR", label: "Mano der.", parent: "forearmR", group: "hand", part: "armR", visible: true, draggable: false, restWorldDeg: 87 },

  { id: "pelvis", label: "Pelvis", handle: "Pelvis", parent: null, group: "hip", part: "torso", visible: false, draggable: false, restWorldDeg: -90 },
  { id: "hipL", label: "Cadera izq.", handle: "Cadera izq.", parent: "pelvis", group: "hip", part: "legL", visible: false, draggable: true, joystick: "thighL", restWorldDeg: 180 },
  { id: "thighL", label: "Muslo izq.", handle: "Rodilla izq.", controls: "shinL", parent: "hipL", group: "thigh", part: "legL", visible: true, draggable: true, restWorldDeg: 93 },
  { id: "shinL", label: "Pierna izq.", handle: "Tobillo izq.", controls: "footL", parent: "thighL", group: "shin", part: "legL", visible: true, draggable: true, restWorldDeg: 90, restSwingDeg: -4 },
  { id: "footL", label: "Pie izq.", parent: "shinL", group: "foot", part: "legL", visible: true, draggable: false, restWorldDeg: 90, restSwingDeg: 72 },

  { id: "hipR", label: "Cadera der.", handle: "Cadera der.", parent: "pelvis", group: "hip", part: "legR", visible: false, draggable: true, joystick: "thighR", restWorldDeg: 0 },
  { id: "thighR", label: "Muslo der.", handle: "Rodilla der.", controls: "shinR", parent: "hipR", group: "thigh", part: "legR", visible: true, draggable: true, restWorldDeg: 87 },
  { id: "shinR", label: "Pierna der.", handle: "Tobillo der.", controls: "footR", parent: "thighR", group: "shin", part: "legR", visible: true, draggable: true, restWorldDeg: 90, restSwingDeg: -4 },
  { id: "footR", label: "Pie der.", parent: "shinR", group: "foot", part: "legR", visible: true, draggable: false, restWorldDeg: 90, restSwingDeg: 72 },
];

export const BONE_BY_ID = Object.fromEntries(BONES.map((b) => [b.id, b])) as Record<BoneId, BoneDef>;

// Dimensiones base de cada preset: longitud y radios (inicio, fin).
type Dim = { len: number; r0: number; r1: number };
type PresetDims = Record<BoneId, Dim> & { bust: number; glutes: number };

const sym = (d: Partial<Record<string, Dim>>) => {
  const out: Record<string, Dim> = {};
  for (const [k, v] of Object.entries(d)) {
    if (k.endsWith("_")) {
      out[k.slice(0, -1) + "L"] = v!;
      out[k.slice(0, -1) + "R"] = v!;
    } else out[k] = v!;
  }
  return out as Record<BoneId, Dim>;
};

const PRESET_DIMS: Record<PresetId, PresetDims> = {
  hombre: {
    ...sym({
      spine: { len: 0.12, r0: 0.07, r1: 0.065 },
      chest: { len: 0.17, r0: 0.068, r1: 0.085 },
      neck: { len: 0.05, r0: 0.027, r1: 0.025 },
      head: { len: 0.13, r0: 0.06, r1: 0.06 },
      clav_: { len: 0.1, r0: 0, r1: 0 },
      upperArm_: { len: 0.17, r0: 0.031, r1: 0.025 },
      forearm_: { len: 0.15, r0: 0.025, r1: 0.018 },
      hand_: { len: 0.07, r0: 0.02, r1: 0.015 },
      hip_: { len: 0.048, r0: 0, r1: 0 },
      pelvis: { len: 0, r0: 0, r1: 0 },
      thigh_: { len: 0.245, r0: 0.046, r1: 0.032 },
      shin_: { len: 0.235, r0: 0.033, r1: 0.022 },
      foot_: { len: 0.07, r0: 0.021, r1: 0.017 },
    }),
    bust: 0,
    glutes: 0.8,
  },
  mujer: {
    ...sym({
      spine: { len: 0.12, r0: 0.077, r1: 0.055 },
      chest: { len: 0.165, r0: 0.056, r1: 0.07 },
      neck: { len: 0.05, r0: 0.022, r1: 0.021 },
      head: { len: 0.125, r0: 0.056, r1: 0.056 },
      clav_: { len: 0.085, r0: 0, r1: 0 },
      upperArm_: { len: 0.16, r0: 0.026, r1: 0.021 },
      forearm_: { len: 0.14, r0: 0.021, r1: 0.015 },
      hand_: { len: 0.065, r0: 0.017, r1: 0.013 },
      hip_: { len: 0.055, r0: 0, r1: 0 },
      pelvis: { len: 0, r0: 0, r1: 0 },
      thigh_: { len: 0.245, r0: 0.049, r1: 0.031 },
      shin_: { len: 0.235, r0: 0.031, r1: 0.019 },
      foot_: { len: 0.065, r0: 0.018, r1: 0.015 },
    }),
    bust: 1,
    glutes: 1,
  },
  nino: {
    ...sym({
      spine: { len: 0.12, r0: 0.075, r1: 0.075 },
      chest: { len: 0.15, r0: 0.075, r1: 0.08 },
      neck: { len: 0.035, r0: 0.03, r1: 0.03 },
      head: { len: 0.2, r0: 0.093, r1: 0.093 },
      clav_: { len: 0.085, r0: 0, r1: 0 },
      upperArm_: { len: 0.14, r0: 0.032, r1: 0.028 },
      forearm_: { len: 0.12, r0: 0.028, r1: 0.022 },
      hand_: { len: 0.06, r0: 0.024, r1: 0.019 },
      hip_: { len: 0.045, r0: 0, r1: 0 },
      pelvis: { len: 0, r0: 0, r1: 0 },
      thigh_: { len: 0.2, r0: 0.048, r1: 0.037 },
      shin_: { len: 0.185, r0: 0.037, r1: 0.027 },
      foot_: { len: 0.06, r0: 0.026, r1: 0.021 },
    }),
    bust: 0,
    glutes: 0.7,
  },
};

export const PRESETS: { id: PresetId; label: string; baseHeight: number }[] = [
  { id: "hombre", label: "Hombre", baseHeight: 1 },
  { id: "mujer", label: "Mujer", baseHeight: 0.94 },
  { id: "nino", label: "Niño", baseHeight: 0.62 },
];

export type BodySettings = {
  height: number; // multiplicador de longitudes
  width: number; // multiplicador de grosores y anchuras
  groups: Record<SizeGroup, number>;
  bust: number; // tamaño del busto (solo "mujer")
  bustLift: number; // altura del busto: -1 (bajo) … 1 (alto)
  glutes: number; // tamaño de los glúteos
  muscle: number; // complexión: -1 curvy/gordo … 0 neutro … 1 muy fuerte
};

export function defaultBody(preset: PresetId): BodySettings {
  return {
    height: 1,
    width: 1,
    groups: Object.fromEntries(SIZE_GROUPS.map((g) => [g.id, 1])) as Record<SizeGroup, number>,
    bust: PRESET_DIMS[preset].bust,
    bustLift: 0,
    glutes: PRESET_DIMS[preset].glutes,
    muscle: 0,
  };
}

export type Pose = {
  // Posición de la pelvis en el mundo, en píxeles del sprite (con la cámara de frente: x derecha, y abajo, z hacia el fondo).
  x: number;
  y: number;
  z?: number;
  // Orientación del personaje en el mundo.
  yaw: number; // giro sobre el eje vertical (0 = de frente)
  pitch: number; // inclinación hacia delante/atrás
  rotation: number; // rotación en el plano frontal
  angles: Record<BoneId, number>; // ángulo local en el plano frontal del padre
  swing: Record<BoneId, number>; // giro local hacia delante (+) / atrás (-)
  twist: Record<BoneId, number>; // torsión sobre el propio eje del hueso
};

const DEG = Math.PI / 180;
const ROOT_BASE = -Math.PI / 2; // la raíz "apunta" hacia arriba

export function defaultAngles(): { angles: Pose["angles"]; swing: Pose["swing"]; twist: Pose["twist"] } {
  const angles = {} as Pose["angles"];
  const swing = {} as Pose["swing"];
  const twist = {} as Pose["twist"];
  for (const b of BONES) {
    const parentWorld = b.parent ? BONE_BY_ID[b.parent].restWorldDeg * DEG : ROOT_BASE;
    angles[b.id] = normAngle(b.restWorldDeg * DEG - parentWorld);
    swing[b.id] = (b.restSwingDeg ?? 0) * DEG;
    twist[b.id] = 0;
  }
  return { angles, swing, twist };
}

export function normAngle(a: number) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

// ---------- Álgebra 3D mínima ----------
export type Vec3 = { x: number; y: number; z: number };
export type Mat3 = number[]; // fila mayor, 9 elementos

const mul = (a: Mat3, b: Mat3): Mat3 => {
  const o = new Array(9);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
};
export const apply = (m: Mat3, v: Vec3): Vec3 => ({
  x: m[0] * v.x + m[1] * v.y + m[2] * v.z,
  y: m[3] * v.x + m[4] * v.y + m[5] * v.z,
  z: m[6] * v.x + m[7] * v.y + m[8] * v.z,
});
const rotX = (a: number): Mat3 => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotY = (a: number): Mat3 => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotZ = (a: number): Mat3 => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const X: Vec3 = { x: 1, y: 0, z: 0 }, Y: Vec3 = { x: 0, y: 1, z: 0 }, Z: Vec3 = { x: 0, y: 0, z: 1 };

/** Píxeles por unidad para una resolución y preset dados. */
export function pixelScale(resolution: number, preset: PresetId, body: BodySettings) {
  const base = PRESETS.find((p) => p.id === preset)!.baseHeight;
  return resolution * 0.86 * base * body.height;
}

// Complexión: multiplicadores de [radio inicio, radio fin] por grupo de tamaño.
// "soft" se aplica con musculatura < 0 (curvy/gordo), "strong" con > 0 (muy fuerte).
// Para el torso se distingue abdomen (spine) y pecho (chest).
type Mul = [number, number];
const SOFT: Partial<Record<BoneId | SizeGroup, Mul>> = {
  spine: [0.4, 0.6], chest: [0.4, 0.12], neck: [0.25, 0.25],
  upperArm: [0.35, 0.25], forearm: [0.15, 0.1], hand: [0.08, 0.08],
  thigh: [0.45, 0.3], shin: [0.25, 0.12], foot: [0.06, 0.06],
};
const STRONG: Partial<Record<BoneId | SizeGroup, Mul>> = {
  spine: [0.05, -0.04], chest: [0.12, 0.32], neck: [0.45, 0.4],
  upperArm: [0.55, 0.25], forearm: [0.5, 0.15], hand: [0.15, 0.1],
  thigh: [0.32, 0.12], shin: [0.45, 0.05], foot: [0.05, 0.05],
};
function muscleMul(id: BoneId, group: SizeGroup, m: number): Mul {
  if (!m) return [1, 1];
  const table = m < 0 ? SOFT : STRONG;
  const k = Math.abs(m);
  const t = table[id] ?? table[group] ?? [0, 0];
  return [1 + t[0] * k, 1 + t[1] * k];
}

function boneDims(id: BoneId, preset: PresetId, body: BodySettings): Dim {
  const def = BONE_BY_ID[id];
  const d = PRESET_DIMS[preset][id];
  const m = body.muscle ?? 0;
  if (def.group === "shoulder" || def.group === "hip") {
    const s = body.width * body.groups.torso;
    // Musculatura: hombros más anchos (fuerte) o caderas más anchas (curvy).
    const k = def.group === "shoulder" ? (m > 0 ? 1 + 0.16 * m : 1) : (m < 0 ? 1 - 0.3 * m : 1);
    return { len: d.len * s * k, r0: 0, r1: 0 };
  }
  const g = body.groups[def.group];
  const [m0, m1] = muscleMul(id, def.group, m);
  return { len: d.len * g, r0: d.r0 * g * body.width * m0, r1: d.r1 * g * body.width * m1 };
}

export type SolvedBone = {
  id: BoneId;
  start: Vec3; // espacio de vista, en píxeles del sprite
  end: Vec3;
  frame: Mat3; // orientación del hueso en espacio de vista (x = dirección del hueso)
  axisAngle: Vec3; // eje de giro de `angles` (espacio de vista)
  axisSwing: Vec3; // eje de giro de `swing`
  r0: number; // radios en píxeles
  r1: number;
};

export type Skeleton = {
  root: Vec3;
  bones: Record<BoneId, SolvedBone>;
  bust: { center: Vec3; r: number }[];
  glutes: { center: Vec3; r: number }[];
  /** Volúmenes extra según la musculatura (tripa, deltoides). */
  extras: { center: Vec3; end?: Vec3; r: number; part: PartGroup }[];
  nose: { center: Vec3; r: number };
  scale: number;
};

/** Orientación (giro, inclinación, rotación). La usan tanto el personaje como la cámara. */
export type Orientation = { yaw: number; pitch: number; rotation: number };
/** Cámara de la escena: gira alrededor del centro del marco. Es común a todos los personajes. */
export type Camera = Orientation;
export const defaultCamera = (): Camera => ({ yaw: 0, pitch: 0, rotation: 0 });

export function orientMatrix(o: Orientation): Mat3 {
  // -yaw: con giro positivo el maniquí mira hacia la derecha de la pantalla.
  return mul(rotZ(o.rotation), mul(rotX(o.pitch), rotY(-o.yaw)));
}
const transpose = (m: Mat3): Mat3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

/** Mundo → pantalla (sin traslación): vectores como direcciones de luz. */
export const worldToView = (cam: Camera, v: Vec3) => apply(orientMatrix(cam), v);
/** Pantalla → mundo (sin traslación). */
export const viewToWorld = (cam: Camera, v: Vec3) => apply(transpose(orientMatrix(cam)), v);

/** Centro de giro de la cámara: el centro del marco. */
const pivotOf = (resolution: number): Vec3 => ({ x: resolution / 2, y: resolution / 2, z: 0 });
/** Posición en pantalla (píxeles del sprite) de un punto del mundo. */
export function projectPoint(cam: Camera, p: Vec3, resolution: number): Vec3 {
  const c = pivotOf(resolution);
  const v = worldToView(cam, { x: p.x - c.x, y: p.y - c.y, z: p.z - c.z });
  return { x: v.x + c.x, y: v.y + c.y, z: v.z + c.z };
}

/** ¿El lado derecho del personaje (eje x local) se ve a la derecha de la pantalla? */
export function facingSide(pose: Pose, cam: Camera = defaultCamera()) {
  const m = mul(orientMatrix(cam), orientMatrix(pose));
  return m[0] >= 0 ? 1 : -1;
}

/** Resuelve la cinemática directa y devuelve posiciones en pantalla (píxeles del sprite). */
export function solve(pose: Pose, preset: PresetId, body: BodySettings, resolution: number, cam: Camera = defaultCamera()): Skeleton {
  const scale = pixelScale(resolution, preset, body);
  const root = projectPoint(cam, { x: pose.x, y: pose.y, z: pose.z ?? 0 }, resolution);
  const rootFrame = mul(orientMatrix(cam), mul(orientMatrix(pose), rotZ(ROOT_BASE)));
  const bones = {} as Record<BoneId, SolvedBone>;

  for (const b of BONES) {
    // BONES está ordenado de forma que el padre siempre aparece antes.
    const parent = b.parent ? bones[b.parent] : null;
    const pFrame = parent ? parent.frame : rootFrame;
    const mid = mul(pFrame, rotZ(pose.angles[b.id]));
    // swing > 0 lleva el hueso hacia -Z (delante); twist gira sobre el propio eje del hueso.
    const frame = mul(mid, mul(rotY(pose.swing[b.id]), rotX(pose.twist?.[b.id] ?? 0)));
    const dir = apply(frame, X);
    const start = parent ? parent.end : root;
    const d = boneDims(b.id, preset, body);
    const len = d.len * scale;
    bones[b.id] = {
      id: b.id,
      start,
      end: { x: start.x + dir.x * len, y: start.y + dir.y * len, z: start.z + dir.z * len },
      frame,
      axisAngle: apply(pFrame, Z),
      axisSwing: apply(mid, Y),
      r0: d.r0 * scale,
      r1: d.r1 * scale,
    };
  }

  const bust: Skeleton["bust"] = [];
  if (preset === "mujer" && body.bust > 0.01) {
    const c = bones.chest;
    const up = apply(c.frame, X), lat = apply(c.frame, Y), fwd = apply(c.frame, Z);
    const len = Math.hypot(c.end.x - c.start.x, c.end.y - c.start.y, c.end.z - c.start.z);
    const w = body.width * body.groups.torso;
    const r = 0.034 * body.bust * w * scale * (1 + Math.max(0, -(body.muscle ?? 0)) * 0.3);
    const t = 0.58 + Math.max(-1, Math.min(1, body.bustLift ?? 0)) * 0.2;
    const chestR = c.r0 + (c.r1 - c.r0) * t;
    const depth = chestR * (BONE_BY_ID.chest.depth ?? 1) * 0.72;
    for (const side of [-1, 1]) {
      const off = 0.034 * w * scale * side;
      bust.push({
        center: {
          // -fwd: el frente del cuerpo mira hacia la cámara en la pose de reposo
          x: c.start.x + up.x * len * t + lat.x * off - fwd.x * depth,
          y: c.start.y + up.y * len * t + lat.y * off - fwd.y * depth,
          z: c.start.z + up.z * len * t + lat.z * off - fwd.z * depth,
        },
        r,
      });
    }
  }

  // Glúteos: siguen a la pelvis (giran con la cadera). +Z del cuerpo es la espalda.
  const glutes: Skeleton["glutes"] = [];
  if ((body.glutes ?? 0) > 0.01) {
    const pf = bones.pelvis.frame;
    const up = apply(pf, X), lat = apply(pf, Y), back = apply(pf, Z);
    const hipR = bones.spine.r0; // anchura de cadera en px
    const r = hipR * 0.58 * body.glutes * (1 + Math.max(0, -(body.muscle ?? 0)) * 0.15);
    const down = hipR * 0.35, sideOff = hipR * 0.42, backOff = hipR * (BONE_BY_ID.spine.depth ?? 1) * 0.55;
    for (const side of [-1, 1]) {
      glutes.push({
        center: {
          x: root.x - up.x * down + lat.x * sideOff * side + back.x * backOff,
          y: root.y - up.y * down + lat.y * sideOff * side + back.y * backOff,
          z: root.z - up.z * down + lat.z * sideOff * side + back.z * backOff,
        },
        r,
      });
    }
  }

  // Nariz: pequeña referencia de hacia dónde mira la cabeza.
  const h = bones.head;
  const hf = apply(h.frame, Z);
  const hc = { x: (h.start.x + h.end.x) / 2, y: (h.start.y + h.end.y) / 2, z: (h.start.z + h.end.z) / 2 };
  const nose = {
    center: { x: hc.x - hf.x * h.r0 * 0.9, y: hc.y - hf.y * h.r0 * 0.9, z: hc.z - hf.z * h.r0 * 0.9 },
    r: h.r0 * 0.26,
  };

  // Volúmenes de complexión. Posición relativa a un hueso: t a lo largo, lateral, adelante (-Z).
  const extras: Skeleton["extras"] = [];
  const m = body.muscle ?? 0;
  const place = (bid: BoneId, t: number, side: number, fwdK: number) => {
    const b = bones[bid];
    const ax = apply(b.frame, X), lat = apply(b.frame, Y), fwd = apply(b.frame, Z);
    const len = Math.hypot(b.end.x - b.start.x, b.end.y - b.start.y, b.end.z - b.start.z);
    const r = b.r0 + (b.r1 - b.r0) * t;
    return {
      x: b.start.x + ax.x * len * t + lat.x * side * r - fwd.x * fwdK * r,
      y: b.start.y + ax.y * len * t + lat.y * side * r - fwd.y * fwdK * r,
      z: b.start.z + ax.z * len * t + lat.z * side * r - fwd.z * fwdK * r,
    };
  };
  if (m < -0.15) {
    // Tripa: más volumen hacia delante en el abdomen.
    const k = (-m - 0.15) / 0.85;
    const sp = bones.spine;
    const rr = sp.r1 * (0.62 + 0.28 * k);
    extras.push({ center: place("spine", 0.45, 0, (BONE_BY_ID.spine.depth ?? 1) * (0.25 + 0.35 * k)), r: rr, part: "torso" });
  }
  if (m > 0.15) {
    const k = (m - 0.15) / 0.85;
    // Deltoides: hombro redondeado sobre el inicio del brazo.
    for (const [arm, part] of [["upperArmL", "armL"], ["upperArmR", "armR"]] as const) {
      const ua = bones[arm];
      extras.push({ center: place(arm, 0.12, 0, 0), r: ua.r0 * (1.05 + 0.12 * k), part });
    }
  }

  return { root, bones, bust, glutes, extras, nose, scale };
}

/** Distancia vertical (en px) desde la pelvis hasta la planta del pie en la pose de reposo. */
export function legLengthPx(preset: PresetId, body: BodySettings, resolution: number) {
  const scale = pixelScale(resolution, preset, body);
  const d = (id: BoneId) => boneDims(id, preset, body);
  const footDrop = Math.cos((BONE_BY_ID.footL.restSwingDeg ?? 0) * DEG);
  return (d("thighL").len + d("shinL").len + d("footL").len * footDrop + d("footL").r1) * scale;
}

export function defaultPose(preset: PresetId, body: BodySettings, resolution: number): Pose {
  const ground = resolution * 0.95;
  return {
    x: resolution / 2,
    y: ground - legLengthPx(preset, body, resolution),
    z: 0,
    yaw: 0,
    pitch: 0,
    rotation: 0,
    ...defaultAngles(),
  };
}

/** Pose reflejada horizontalmente (izquierda ↔ derecha). */
export function mirrorPose(p: Pose, resolution: number): Pose {
  const swap = (id: BoneId) => (id.endsWith("L") ? id.slice(0, -1) + "R" : id.endsWith("R") ? id.slice(0, -1) + "L" : id) as BoneId;
  const angles = {} as Pose["angles"];
  const swing = {} as Pose["swing"];
  const twist = {} as Pose["twist"];
  for (const b of BONES) {
    angles[b.id] = -p.angles[swap(b.id)];
    swing[b.id] = p.swing[swap(b.id)];
    twist[b.id] = -(p.twist?.[swap(b.id)] ?? 0);
  }
  return { ...p, x: resolution - p.x, yaw: -p.yaw, rotation: -p.rotation, angles, swing, twist };
}

const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

/**
 * Gira el hueso `boneId` para que el punto `effector` (fin de ese hueso o de un descendiente)
 * se acerque al punto de pantalla (mx, my). Usa el eje (plano frontal o adelante/atrás) que más
 * mira a la cámara; con `otherAxis` usa el otro.
 */
export function rotateToward(
  pose: Pose, sk: Skeleton, boneId: BoneId, effector: Vec3, mx: number, my: number, otherAxis = false,
): Pose {
  const b = sk.bones[boneId];
  const useAngle = (Math.abs(b.axisAngle.z) >= Math.abs(b.axisSwing.z)) !== otherAxis;
  const A = useAngle ? b.axisAngle : b.axisSwing;
  // Punto del rayo (ortográfico, dirección z) sobre el plano que contiene el efector, normal A.
  const pz = Math.abs(A.z) > 0.12 ? effector.z - (A.x * (mx - effector.x) + A.y * (my - effector.y)) / A.z : effector.z;
  const P = { x: mx, y: my, z: pz };
  const proj = (v: Vec3) => { const k = dot(v, A); return { x: v.x - A.x * k, y: v.y - A.y * k, z: v.z - A.z * k }; };
  const e = proj(sub(effector, b.start));
  const t = proj(sub(P, b.start));
  if (Math.hypot(e.x, e.y, e.z) < 1e-6 || Math.hypot(t.x, t.y, t.z) < 1e-6) return pose;
  const delta = Math.atan2(dot(A, cross(e, t)), dot(e, t));
  if (useAngle) return { ...pose, angles: { ...pose.angles, [boneId]: normAngle(pose.angles[boneId] + delta) } };
  return { ...pose, swing: { ...pose.swing, [boneId]: normAngle(pose.swing[boneId] + delta) } };
}

// ---------- Poses predefinidas ----------
// Cada pose indica, por hueso, el ángulo en el plano frontal ("mundo", en grados: 90 = abajo,
// 0 = derecha de la pantalla, -90 = arriba) y/o el giro adelante (+) / atrás (-) local.
// Lo que no se indica toma el valor de la pose de reposo.

type PoseSpec = Partial<Record<BoneId, { w?: number; s?: number; t?: number }>>;

export type PosePresetId =
  | "reposo" | "tpose" | "apose" | "caminar" | "correr" | "saltar"
  | "saludar" | "sentado" | "agachado" | "guardia" | "brazos_cruzados" | "señalar"
  // Lucha (arquetipos de juegos de lucha 2D; pensadas para verse de perfil o 3/4)
  | "karate" | "kungfu" | "boxeo" | "luchador" | "sumo" | "bestia" | "muaythai"
  | "energia" | "gancho" | "patada_alta" | "barrido" | "bloqueo"
  // Armas
  | "pistola_apuntar" | "pistola_dos" | "pistola_baja" | "pistola_alto" | "rifle_apuntar" | "rifle_guardia" | "katana_media" | "katana_alta" | "katana_corte" | "bate_listo" | "bate_hombro" | "mandoble_guardia" | "mandoble_hombro" | "mandoble_golpe";

export type PoseCategory = "basicas" | "lucha" | "pistola" | "rifle" | "katana" | "bate" | "mandoble";

export const POSE_PRESETS: { id: PosePresetId; label: string; cat?: PoseCategory; spec: PoseSpec }[] = [
  { id: "reposo", label: "Reposo", spec: {} },
  {
    id: "tpose", label: "Pose en T", spec: {
      upperArmL: { w: 180 }, forearmL: { w: 180, s: 0 }, handL: { w: 180 },
      upperArmR: { w: 0 }, forearmR: { w: 0, s: 0 }, handR: { w: 0 },
      thighL: { w: 92 }, thighR: { w: 88 }, shinL: { s: 0 }, shinR: { s: 0 },
    },
  },
  {
    id: "apose", label: "Pose en A", spec: {
      upperArmL: { w: 135 }, forearmL: { w: 135, s: 0 }, handL: { w: 135 },
      upperArmR: { w: 45 }, forearmR: { w: 45, s: 0 }, handR: { w: 45 },
    },
  },
  {
    id: "caminar", label: "Caminar", spec: {
      pelvis: { t: 8 }, chest: { t: -12 },
      thighL: { w: 91, s: 26 }, shinL: { w: 90, s: -12 },
      thighR: { w: 89, s: -20 }, shinR: { w: 90, s: -28 },
      upperArmL: { w: 96, s: -22 }, forearmL: { s: 14 },
      upperArmR: { w: 84, s: 24 }, forearmR: { s: 22 },
    },
  },
  {
    id: "correr", label: "Correr", spec: {
      pelvis: { t: 14 }, spine: { s: 10 }, chest: { s: 4, t: -22 },
      thighL: { w: 91, s: 60 }, shinL: { w: 90, s: -80 },
      thighR: { w: 89, s: -28 }, shinR: { w: 90, s: -70 },
      upperArmL: { w: 98, s: -50 }, forearmL: { s: 85 },
      upperArmR: { w: 82, s: 45 }, forearmR: { s: 90 },
    },
  },
  {
    id: "saltar", label: "Salto", spec: {
      upperArmL: { w: -140 }, forearmL: { w: -125, s: 0 }, handL: { w: -120 },
      upperArmR: { w: -40 }, forearmR: { w: -55, s: 0 }, handR: { w: -60 },
      thighL: { w: 112 }, shinL: { w: 106, s: 0 }, thighR: { w: 68 }, shinR: { w: 74, s: 0 },
    },
  },
  {
    id: "saludar", label: "Saludar", spec: {
      upperArmR: { w: -28 }, forearmR: { w: -95, s: 0 }, handR: { w: -95 },
    },
  },
  {
    id: "señalar", label: "Señalar", spec: {
      upperArmR: { w: 0, s: 60 }, forearmR: { w: 0, s: 0 }, handR: { w: 0 },
      head: { w: -90 },
    },
  },
  {
    id: "brazos_cruzados", label: "Brazos cruzados", spec: {
      upperArmL: { w: 100, s: 25 }, forearmL: { w: 10, s: 60 }, handL: { w: 10 },
      upperArmR: { w: 80, s: 25 }, forearmR: { w: 170, s: 62 }, handR: { w: 170 },
    },
  },
  {
    id: "guardia", label: "Guardia", spec: {
      pelvis: { t: -25 }, spine: { s: 6 }, chest: { t: 15 },
      upperArmL: { w: 100, s: 30 }, forearmL: { w: 95, s: 115 },
      upperArmR: { w: 80, s: 35 }, forearmR: { w: 85, s: 120 },
      thighL: { w: 97, s: 14 }, shinL: { s: -18 }, thighR: { w: 83, s: -14 }, shinR: { s: -18 },
    },
  },
  {
    id: "sentado", label: "Sentado", spec: {
      thighL: { w: 92, s: 88 }, shinL: { w: 90, s: -88 },
      thighR: { w: 88, s: 88 }, shinR: { w: 90, s: -88 },
      upperArmL: { s: 10 }, forearmL: { s: 45 }, upperArmR: { s: 10 }, forearmR: { s: 45 },
    },
  },
  {
    id: "agachado", label: "Agachado", spec: {
      spine: { s: 28 }, chest: { s: 8 }, neck: { s: -20 },
      thighL: { w: 100, s: 110 }, shinL: { w: 90, s: -140 },
      thighR: { w: 80, s: 110 }, shinR: { w: 90, s: -140 },
      upperArmL: { s: 40 }, forearmL: { s: 30 }, upperArmR: { s: 40 }, forearmR: { s: 30 },
    },
  },
  // ---------- Lucha ----------
  // Lado izquierdo (L) = el que queda hacia la cámara cuando el maniquí mira a la derecha: pierna y brazo adelantados.
  // La pelvis (torsión, ladeo e inclinación) y el torso giran en sentidos opuestos para dar dinamismo.
  {
    id: "karate", label: "Karate", cat: "lucha", spec: {
      pelvis: { w: -84, s: 6, t: 28 }, spine: { s: 12, t: -8 }, chest: { t: -14 }, neck: { s: -10 }, head: { t: -8 },
      thighL: { w: 100, s: 60 }, shinL: { s: -70 }, thighR: { w: 86, s: -24 }, shinR: { s: -32 },
      upperArmL: { w: 98, s: 55 }, forearmL: { s: 70 }, upperArmR: { w: 80, s: 20 }, forearmR: { s: 130 },
    },
  },
  {
    id: "kungfu", label: "Kung-fu", cat: "lucha", spec: {
      pelvis: { w: -80, s: 8, t: 32 }, spine: { w: -96, s: 6, t: -10 }, chest: { t: -18 }, neck: { w: -86 },
      thighL: { w: 104, s: 64 }, shinL: { s: -78 }, thighR: { w: 82, s: -30 }, shinR: { s: -38 },
      upperArmL: { w: 90, s: 80 }, forearmL: { s: 10 }, handL: { s: -70 }, upperArmR: { w: 70, s: -35 },
      forearmR: { s: 120 },
    },
  },
  {
    id: "boxeo", label: "Boxeo", cat: "lucha", spec: {
      pelvis: { w: -85, s: 6, t: 22 }, spine: { s: 18, t: -12 }, chest: { w: -94, t: -18 }, neck: { s: -18 },
      thighL: { w: 97, s: 36 }, shinL: { s: -46 }, thighR: { w: 84, s: -4 }, shinR: { s: -36 },
      upperArmL: { w: 102, s: 40 }, forearmL: { w: 94, s: 120 }, upperArmR: { w: 78, s: 22 },
      forearmR: { w: 86, s: 134 },
    },
  },
  {
    id: "luchador", label: "Luchador", cat: "lucha", spec: {
      pelvis: { w: -84, t: 10 }, spine: { w: -95, s: 18 }, chest: { t: -12 }, neck: { s: -18 },
      thighL: { w: 116, s: 42 }, shinL: { w: 94, s: -56 }, thighR: { w: 62, s: 30 }, shinR: { w: 86, s: -44 },
      upperArmL: { w: 168, s: 40 }, forearmL: { w: 185, s: 80 }, upperArmR: { w: 28, s: 20 }, forearmR: { w: 20, s: 60 },
    },
  },
  {
    id: "sumo", label: "Sumo", cat: "lucha", spec: {
      pelvis: { w: -86, t: 12 }, spine: { w: -93, s: 16 }, chest: { t: -14 }, neck: { s: -16 },
      thighL: { w: 152, s: 32 }, shinL: { w: 98, s: -36 }, thighR: { w: 28, s: 28 }, shinR: { w: 82, s: -32 },
      upperArmL: { w: 118, s: 26 }, forearmL: { w: 100, s: 22 }, upperArmR: { w: 80, s: 75 }, forearmR: { w: 82, s: 10 },
      handR: { s: -75 },
    },
  },
  {
    id: "bestia", label: "Bestia", cat: "lucha", spec: {
      pelvis: { s: 12, t: 6 }, spine: { w: -92, s: 68 }, chest: { s: 20 }, neck: { s: -70 }, head: { s: -20 },
      thighL: { w: 108, s: 30 }, shinL: { w: 92, s: -40 }, thighR: { w: 74, s: 24 }, shinR: { w: 88, s: -36 },
      upperArmL: { w: 108, s: 88 }, forearmL: { w: 108, s: -4 }, upperArmR: { w: 72, s: 82 }, forearmR: { w: 72, s: 4 },
    },
  },
  {
    id: "muaythai", label: "Muay thai", cat: "lucha", spec: {
      pelvis: { w: -82, s: -4, t: 18 }, spine: { w: -95, s: -2, t: -6 }, chest: { t: -12 }, neck: { s: 4 },
      thighL: { w: 96, s: 40 }, shinL: { s: -46 }, footL: { s: 95 }, thighR: { w: 86, s: -6 }, shinR: { s: -16 },
      upperArmL: { w: 94, s: 66 }, forearmL: { s: 36 }, upperArmR: { w: 82, s: 30 }, forearmR: { s: 130 },
    },
  },
  {
    id: "energia", label: "Bola de energía", cat: "lucha", spec: {
      pelvis: { w: -84, s: 8, t: -24 }, spine: { s: 14, t: -10 }, chest: { t: -14 }, neck: { s: -12 },
      thighL: { w: 100, s: 58 }, shinL: { s: -62 }, thighR: { w: 84, s: -34 }, shinR: { s: -8 },
      upperArmL: { w: 76, s: 72 }, forearmL: { w: 76, s: 0 }, handL: { w: 76, s: -80 }, upperArmR: { w: 104, s: 72 },
      forearmR: { w: 104, s: 0 }, handR: { w: 104, s: 80 },
    },
  },
  {
    id: "gancho", label: "Gancho ascendente", cat: "lucha", spec: {
      pelvis: { w: -78, t: -30 }, spine: { w: -82, s: -8, t: -12 }, chest: { w: -80, t: -22 }, neck: { s: -8 },
      thighL: { w: 96, s: 92 }, shinL: { s: -105 }, thighR: { w: 86, s: -10 }, shinR: { s: -8 }, footR: { s: 105 },
      upperArmR: { w: -76, s: 14 }, forearmR: { w: -86, s: 0 }, handR: { w: -86 }, upperArmL: { w: 104, s: 36 },
      forearmL: { s: 100 },
    },
  },
  {
    id: "patada_alta", label: "Patada alta", cat: "lucha", spec: {
      pelvis: { w: -70, t: 38 }, spine: { w: -106, s: -20 }, chest: { s: 4, t: -18 }, neck: { w: -82, s: 14 },
      thighL: { w: 96, s: 108 }, shinL: { s: 0 }, footL: { s: 30 }, thighR: { w: 88, s: -10 }, shinR: { s: -6 },
      upperArmL: { w: 104, s: 44 }, forearmL: { s: 110 }, upperArmR: { w: 70, s: -40 }, forearmR: { s: 80 },
    },
  },
  {
    id: "barrido", label: "Barrido", cat: "lucha", spec: {
      pelvis: { w: -82, t: 26 }, spine: { w: -98, s: 72 }, chest: { s: 10 }, neck: { s: -62 },
      thighL: { w: 102, s: 78 }, shinL: { s: 4 }, footL: { s: 10 }, thighR: { w: 80, s: 118 }, shinR: { s: -150 },
      // con el torso tan inclinado, la mano delantera apoya justo en el suelo
      upperArmL: { w: 100, s: 18 }, forearmL: { w: 100, s: 0 }, upperArmR: { w: 80, s: 0 }, forearmR: { s: 120 },
    },
  },
  {
    id: "bloqueo", label: "Bloqueo agachado", cat: "lucha", spec: {
      pelvis: { w: -86, s: 10, t: 24 }, spine: { s: 24, t: -6 }, chest: { t: -12 }, neck: { s: -22 },
      thighL: { w: 98, s: 88 }, shinL: { s: -96 }, thighR: { w: 84, s: 12 }, shinR: { s: -108 }, footR: { s: 40 },
      upperArmL: { w: 100, s: 36 }, forearmL: { w: 80, s: 118 }, upperArmR: { w: 80, s: 30 },
      forearmR: { w: 96, s: 128 },
    },
  },
  // ---------- Armas (en la mano derecha; solo se muestran con el arma equipada) ----------
  // Brazos calculados con restricciones articulares (codo de bisagra, límites de muñeca y rotación del antebrazo)
  // para que la mano agarre el arma, el arma apunte donde debe y, a dos manos, la otra mano agarre el mango.
  {
    id: "pistola_apuntar", label: "Apuntar", cat: "pistola", spec: {
      pelvis: { w: -86, t: -18 }, spine: { t: -8 }, chest: { t: -22 }, neck: { t: 16 }, head: { s: -4, t: 10 },
      thighL: { w: 97, s: 10 }, shinL: { s: -14 }, thighR: { w: 86, s: -12 }, shinR: { s: -10 },
      upperArmL: { w: 104, s: -4 }, forearmL: { w: 104, s: 18 }, upperArmR: { w: -12, s: 40, t: 0 },
      forearmR: { w: -12, s: 64, t: -8 }, handR: { w: -12, s: -44 },
    },
  },
  {
    id: "pistola_dos", label: "Apuntar a dos manos", cat: "pistola", spec: {
      pelvis: { w: -88, t: -6 }, spine: { s: 8 }, chest: { t: -6 }, neck: { s: -8, t: 4 }, head: { s: -4 },
      thighL: { w: 97, s: 14 }, shinL: { s: -24 }, thighR: { w: 84, s: -10 }, shinR: { s: -16 },
      upperArmR: { w: 18, s: 68, t: 6 }, forearmR: { w: 18, s: 80, t: 13 }, handR: { w: 18, s: -63 },
      upperArmL: { w: 195, s: 74, t: 5 }, forearmL: { w: 195, s: 72, t: 0 }, handL: { w: 195, s: 0 },
    },
  },
  {
    id: "pistola_baja", label: "Pistola baja", cat: "pistola", spec: {
      pelvis: { w: -87, t: -8 }, spine: { s: 6 }, chest: { t: -6 }, neck: { s: -6 }, thighL: { w: 97, s: 10 },
      shinL: { s: -18 }, thighR: { w: 84, s: -8 }, shinR: { s: -14 }, upperArmR: { w: 111, s: 15, t: 0 },
      forearmR: { w: 111, s: 65, t: 17 }, handR: { w: 101, s: -29 }, upperArmL: { w: 244, s: 112, t: 0 },
      forearmL: { w: 244, s: 50, t: 0 }, handL: { w: 244, s: 0 },
    },
  },
  {
    id: "pistola_alto", label: "Pistola en alto", cat: "pistola", spec: {
      pelvis: { w: -84, t: -10 }, spine: { s: -2 }, chest: { w: -92, t: -10 }, neck: { t: -14 }, head: { t: -10 },
      thighL: { w: 99, s: 4 }, thighR: { w: 84, s: -4 }, shinR: { s: -8 }, upperArmL: { w: 106, s: -6 },
      forearmL: { w: 106, s: 14 }, upperArmR: { w: 103, s: 48, t: 17 }, forearmR: { w: 103, s: 150, t: 0 },
      handR: { w: 103, s: -21 },
    },
  },
  {
    id: "rifle_apuntar", label: "Apuntar", cat: "rifle", spec: {
      pelvis: { w: -86, t: -24 }, spine: { s: 6, t: -10 }, chest: { t: -20 }, neck: { s: -12, t: 18 }, head: { t: 6 },
      thighL: { w: 98, s: 16 }, shinL: { s: -18 }, thighR: { w: 84, s: -14 }, shinR: { s: -12 },
      upperArmR: { w: 149, s: -1, t: -8 }, forearmR: { w: 149, s: 148, t: 1 }, handR: { w: 149, s: -29 },
      upperArmL: { w: 186, s: 134, t: 0 }, forearmL: { w: 186, s: 3, t: 0 }, handL: { w: 186, s: 0 },
    },
  },
  {
    id: "rifle_guardia", label: "En guardia", cat: "rifle", spec: {
      pelvis: { w: -87, t: -14 }, spine: { s: 6 }, chest: { t: -8 }, neck: { s: -6, t: 8 }, thighL: { w: 97, s: 10 },
      shinL: { s: -16 }, thighR: { w: 84, s: -8 }, shinR: { s: -14 }, upperArmR: { w: 89, s: -24, t: 15 },
      forearmR: { w: 89, s: 105, t: 0 }, handR: { w: 89, s: -8 }, upperArmL: { w: 66, s: 42, t: 0 },
      forearmL: { w: 66, s: 3, t: -2 }, handL: { w: 66, s: 0 },
    },
  },
  {
    id: "katana_media", label: "Guardia media", cat: "katana", spec: {
      pelvis: { w: -88, t: 8 }, spine: { s: 4 }, chest: { t: -4 }, neck: { s: -4 }, thighR: { w: 86, s: 24 },
      shinR: { s: -28 }, thighL: { w: 96, s: -16 }, shinL: { s: -14 }, footL: { s: 95 },
      upperArmR: { w: 125, s: 49, t: -5 }, forearmR: { w: 125, s: 31, t: 27 }, handR: { w: 125, s: -42 },
      upperArmL: { w: 89, s: 24, t: -42 }, forearmL: { w: 89, s: 62, t: 0 }, handL: { w: 89, s: 0 },
    },
  },
  {
    id: "katana_alta", label: "Guardia alta", cat: "katana", spec: {
      pelvis: { w: -88, t: 8 }, spine: { s: -2 }, neck: { s: -2 }, thighR: { w: 86, s: 24 }, shinR: { s: -28 },
      thighL: { w: 96, s: -16 }, shinL: { s: -14 }, footL: { s: 95 }, upperArmR: { w: 58, s: 140, t: -20 },
      forearmR: { w: 58, s: 80, t: 0 }, handR: { w: 58, s: -62 }, upperArmL: { w: 133, s: 108, t: 21 },
      forearmL: { w: 133, s: 92, t: 0 }, handL: { w: 133, s: -4 },
    },
  },
  {
    id: "katana_corte", label: "Corte", cat: "katana", spec: {
      pelvis: { w: -86, s: 8, t: 12 }, spine: { s: 18 }, chest: { t: -6 }, neck: { s: -16 }, thighR: { w: 86, s: 56 },
      shinR: { s: -62 }, thighL: { w: 96, s: -28 }, shinL: { s: -6 }, footL: { s: 100 },
      upperArmR: { w: 122, s: 44, t: 0 }, forearmR: { w: 122, s: 54, t: 0 }, handR: { w: 122, s: -73 },
      upperArmL: { w: 48, s: 3, t: 0 }, forearmL: { w: 48, s: 85, t: -2 }, handL: { w: 48, s: 0 },
    },
  },
  {
    id: "bate_listo", label: "Listo para batear", cat: "bate", spec: {
      pelvis: { w: -88, t: -6 }, spine: { s: 12 }, chest: { t: -14 }, neck: { s: -10, t: -30 }, head: { t: -30 },
      thighL: { w: 106, s: 10 }, shinL: { s: -24 }, thighR: { w: 76, s: 12 }, shinR: { s: -26 },
      upperArmR: { w: 78, s: 19, t: 24 }, forearmR: { w: 78, s: 137, t: 0 }, handR: { w: 78, s: 2 },
      upperArmL: { w: 194, s: 78, t: -4 }, forearmL: { w: 194, s: 100, t: 0 }, handL: { w: 194, s: 0 },
    },
  },
  {
    id: "bate_hombro", label: "Al hombro", cat: "bate", spec: {
      pelvis: { w: -85, t: -6 }, chest: { t: -4 }, neck: { t: 6 }, thighL: { w: 97, s: -6 }, shinL: { s: -6 },
      thighR: { w: 84, s: 8 }, shinR: { s: -12 }, upperArmL: { w: 104, s: -4 }, forearmL: { w: 104, s: 18 },
      upperArmR: { w: -62, s: 77, t: 2 }, forearmR: { w: -62, s: 111, t: -12 }, handR: { w: -62, s: 35 },
    },
  },
  {
    id: "mandoble_guardia", label: "Guardia", cat: "mandoble", spec: {
      pelvis: { w: -88, t: 10 }, spine: { s: 6 }, neck: { s: -6 }, thighR: { w: 86, s: 30 }, shinR: { s: -34 },
      thighL: { w: 97, s: -20 }, shinL: { s: -12 }, footL: { s: 95 }, upperArmR: { w: 120, s: 15, t: 16 },
      forearmR: { w: 120, s: 97, t: 15 }, handR: { w: 123, s: -50 }, upperArmL: { w: 101, s: 3, t: -45 },
      forearmL: { w: 101, s: 90, t: 0 }, handL: { w: 101, s: 0 },
    },
  },
  {
    id: "mandoble_hombro", label: "Al hombro", cat: "mandoble", spec: {
      pelvis: { w: -86, t: -8 }, spine: { s: 4 }, chest: { t: -8 }, neck: { t: 8 }, thighL: { w: 97, s: -8 },
      shinL: { s: -8 }, thighR: { w: 84, s: 10 }, shinR: { s: -14 }, upperArmR: { w: 14, s: 60, t: 45 },
      forearmR: { w: 14, s: 118, t: -1 }, handR: { w: 14, s: 21 }, upperArmL: { w: 212, s: 91, t: -22 },
      forearmL: { w: 212, s: 71, t: 0 }, handL: { w: 212, s: 0 },
    },
  },
  {
    id: "mandoble_golpe", label: "Golpe", cat: "mandoble", spec: {
      pelvis: { w: -85, s: 10, t: 14 }, spine: { s: 24 }, chest: { t: -8 }, neck: { s: -20 }, thighR: { w: 86, s: 62 },
      shinR: { s: -66 }, thighL: { w: 96, s: -30 }, shinL: { s: -4 }, footL: { s: 100 },
      upperArmR: { w: -78, s: 114, t: 80 }, forearmR: { w: -78, s: 0, t: 23 }, handR: { w: -53, s: -66 },
      upperArmL: { w: 46, s: 0, t: 0 }, forearmL: { w: 46, s: 85, t: 0 }, handL: { w: 46, s: 7 },
    },
  },
];

/** Ángulos locales (angles/swing) de una pose predefinida. */
export function presetAngles(id: PosePresetId): { angles: Pose["angles"]; swing: Pose["swing"]; twist: Pose["twist"] } {
  const spec = POSE_PRESETS.find((p) => p.id === id)!.spec;
  const world = {} as Record<BoneId, number>;
  const angles = {} as Pose["angles"];
  const swing = {} as Pose["swing"];
  const twist = {} as Pose["twist"];
  for (const b of BONES) {
    twist[b.id] = (spec[b.id]?.t ?? 0) * DEG;
    world[b.id] = (spec[b.id]?.w ?? b.restWorldDeg) * DEG;
    const parentWorld = b.parent ? world[b.parent] : ROOT_BASE;
    angles[b.id] = normAngle(world[b.id] - parentWorld);
    swing[b.id] = (spec[b.id]?.s ?? b.restSwingDeg ?? 0) * DEG;
  }
  return { angles, swing, twist };
}

/** Punto más bajo de los pies (en px del sprite) en una pose dada. */
export function feetBottom(pose: Pose, preset: PresetId, body: BodySettings, resolution: number) {
  const sk = solve(pose, preset, body, resolution);
  let bottom = -Infinity;
  for (const id of ["shinL", "shinR", "footL", "footR"] as BoneId[]) {
    const b = sk.bones[id];
    bottom = Math.max(bottom, b.start.y + b.r0, b.end.y + b.r1);
  }
  return bottom;
}
