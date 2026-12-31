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
  { id: "spine", label: "Abdomen", handle: "Diafragma", parent: null, group: "torso", part: "torso", visible: true, draggable: true, joystick: "chest", depth: 0.8, restWorldDeg: -90 },
  { id: "chest", label: "Pecho", handle: "Base del cuello", controls: "spine", parent: "spine", group: "torso", part: "torso", visible: true, draggable: true, depth: 0.72, restWorldDeg: -90 },
  { id: "neck", label: "Cuello", handle: "Cuello", parent: "chest", group: "neck", part: "torso", visible: true, draggable: true, restWorldDeg: -90 },
  { id: "head", label: "Cabeza", handle: "Cabeza", parent: "neck", group: "head", part: "head", visible: true, draggable: true, inset: true, restWorldDeg: -90 },

  { id: "clavL", label: "Hombro izq.", handle: "Hombro izq.", parent: "chest", group: "shoulder", part: "armL", visible: false, draggable: true, joystick: "upperArmL", restWorldDeg: 180 },
  { id: "upperArmL", label: "Brazo izq.", handle: "Codo izq.", controls: "forearmL", parent: "clavL", group: "upperArm", part: "armL", visible: true, draggable: true, restWorldDeg: 102 },
  { id: "forearmL", label: "Antebrazo izq.", handle: "Muñeca izq.", controls: "handL", parent: "upperArmL", group: "forearm", part: "armL", visible: true, draggable: true, restWorldDeg: 96, restSwingDeg: 8 },
  { id: "handL", label: "Mano izq.", handle: "Mano izq.", parent: "forearmL", group: "hand", part: "armL", visible: true, draggable: true, joystick: "handL", restWorldDeg: 93 },

  { id: "clavR", label: "Hombro der.", handle: "Hombro der.", parent: "chest", group: "shoulder", part: "armR", visible: false, draggable: true, joystick: "upperArmR", restWorldDeg: 0 },
  { id: "upperArmR", label: "Brazo der.", handle: "Codo der.", controls: "forearmR", parent: "clavR", group: "upperArm", part: "armR", visible: true, draggable: true, restWorldDeg: 78 },
  { id: "forearmR", label: "Antebrazo der.", handle: "Muñeca der.", controls: "handR", parent: "upperArmR", group: "forearm", part: "armR", visible: true, draggable: true, restWorldDeg: 84, restSwingDeg: 8 },
  { id: "handR", label: "Mano der.", handle: "Mano der.", parent: "forearmR", group: "hand", part: "armR", visible: true, draggable: true, joystick: "handR", restWorldDeg: 87 },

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

export const mul = (a: Mat3, b: Mat3): Mat3 => {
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
export const rotX = (a: number): Mat3 => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
export const rotY = (a: number): Mat3 => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
export const rotZ = (a: number): Mat3 => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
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
/**
 * Cámara de la escena, común a todos los personajes. `target`: punto del mundo que queda en el centro del marco
 * (el encuadre); la cámara gira alrededor de él. Sin él, el centro del marco.
 */
export type Camera = Orientation & { target?: Vec3 };
export const defaultCamera = (): Camera => ({ yaw: 0, pitch: 0, rotation: 0 });

export function orientMatrix(o: Orientation): Mat3 {
  // -yaw: con giro positivo el maniquí mira hacia la derecha de la pantalla.
  return mul(rotZ(o.rotation), mul(rotX(o.pitch), rotY(-o.yaw)));
}
const transpose = (m: Mat3): Mat3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

/**
 * Ángulos (yaw, pitch, rotation) de una matriz M = rotZ(rotation)·rotX(pitch)·rotY(−yaw). De las dos soluciones
 * se elige la más cercana a `near`, para que el giro sea continuo.
 */
export function orientFromMatrix(M: Mat3, near: Orientation): Orientation {
  const sp = Math.max(-1, Math.min(1, M[7])), c0 = Math.hypot(M[6], M[8]);
  const sols: Orientation[] = [];
  for (const cp of [c0, -c0]) {
    const p = Math.atan2(sp, cp);
    if (Math.abs(cp) < 1e-6) {
      // Bloqueo de cardán: se conserva el yaw y se despeja la rotación.
      const q = -near.yaw, R = mul(M, mul(transpose(rotY(q)), transpose(rotX(p))));
      sols.push({ yaw: near.yaw, pitch: p, rotation: Math.atan2(R[3], R[0]) });
      break;
    }
    const q = Math.atan2(-M[6] / cp, M[8] / cp), r = Math.atan2(-M[1] / cp, M[4] / cp);
    sols.push({ yaw: -q, pitch: p, rotation: r });
  }
  const dist = (o: Orientation) => {
    const d = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    return d(o.yaw, near.yaw) + d(o.pitch, near.pitch) + d(o.rotation, near.rotation);
  };
  const best = sols.reduce((a, b) => (dist(b) < dist(a) ? b : a));
  // Se mantienen los ángulos cerca de los anteriores (sin saltos de 360°).
  const unwrap = (v: number, ref: number) => ref + Math.atan2(Math.sin(v - ref), Math.cos(v - ref));
  return { yaw: unwrap(best.yaw, near.yaw), pitch: unwrap(best.pitch, near.pitch), rotation: unwrap(best.rotation, near.rotation) };
}

/**
 * Gira un objeto como una bola bajo la mano, en ejes de la pantalla: `side` lo ladea (alrededor del eje de la
 * vista, arrastre horizontal) y `tilt` lo inclina hacia delante o atrás (eje horizontal de la pantalla).
 */
export function tumble(o: Orientation, cam: Orientation, side: number, tilt: number): Orientation {
  const C = orientMatrix(cam);
  const M = mul(transpose(C), mul(mul(rotZ(side), rotX(tilt)), mul(C, orientMatrix(o))));
  return orientFromMatrix(M, o);
}

/** Mundo → pantalla (sin traslación): vectores como direcciones de luz. */
export const worldToView = (cam: Camera, v: Vec3) => apply(orientMatrix(cam), v);
/** Pantalla → mundo (sin traslación). */
export const viewToWorld = (cam: Camera, v: Vec3) => apply(transpose(orientMatrix(cam)), v);

/** Centro de giro de la cámara: el centro del marco. */
const pivotOf = (resolution: number): Vec3 => ({ x: resolution / 2, y: resolution / 2, z: 0 });
/** Posición en pantalla (píxeles del sprite) de un punto del mundo. */
export function projectPoint(cam: Camera, p: Vec3, resolution: number): Vec3 {
  const c = pivotOf(resolution), t = cam.target ?? c;
  const v = worldToView(cam, { x: p.x - t.x, y: p.y - t.y, z: p.z - t.z });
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

// ---------- Límites articulares ----------
// Rangos de movimiento aproximados de una persona flexible (en grados, ángulos locales):
// a = plano frontal del padre, s = adelante (+) / atrás (-), t = torsión. Se definen para el lado
// derecho; el izquierdo es su reflejo (a y t cambian de signo). `bend` limita la flexión total.
type Range = [number, number];
type Limit = { a?: Range; s?: Range; t?: Range; bend?: number };
const LIMITS_R: Partial<Record<string, Limit>> = {
  pelvis: { a: [-40, 40], s: [-60, 60], t: [-60, 60] },
  spine: { a: [-40, 40], s: [-35, 90], t: [-45, 45] },
  chest: { a: [-35, 35], s: [-30, 50], t: [-45, 45] },
  neck: { a: [-35, 35], s: [-55, 50], t: [-50, 50] },
  head: { a: [-30, 30], s: [-40, 40], t: [-45, 45] },
  // Hombro: casi todo el rango; lo que lo frena de verdad es el propio cuerpo (hitbox).
  upperArm: { a: [-130, 160], s: [-75, 180], t: [-90, 90] },
  // Codo: bisagra que no se hiperextiende (la flexión lateral equivale a girar el húmero).
  forearm: { a: [-150, 150], s: [-5, 155], t: [-90, 90], bend: 155 },
  // Muñeca: a = flexión (+, hacia la palma) / extensión; s = desviación hacia el pulgar (+) / meñique (-).
  hand: { a: [-75, 80], s: [-50, 30], t: [-25, 25] },
  thigh: { a: [-5, 115], s: [-40, 135], t: [-50, 50] },
  // Rodilla: bisagra hacia atrás.
  shin: { a: [-8, 8], s: [-155, 2], t: [-30, 30] },
  // Tobillo: 72° es el pie apoyado; menos = punta estirada, más = punta hacia la espinilla.
  foot: { a: [-25, 25], s: [25, 115], t: [-20, 20] },
};

/** Límites (en radianes) de un hueso, o null si es fijo / sin límite. */
export function jointLimits(id: BoneId): { a?: Range; s?: Range; t?: Range; bend?: number } | null {
  const side = id.endsWith("L") ? -1 : id.endsWith("R") ? 1 : 0;
  const key = side ? id.slice(0, -1) : id;
  const l = LIMITS_R[key];
  if (!l) return null;
  const r = (v: Range | undefined, flip: boolean): Range | undefined =>
    v && (flip && side < 0 ? [-v[1] * DEG, -v[0] * DEG] : [v[0] * DEG, v[1] * DEG]);
  return { a: r(l.a, true), s: r(l.s, false), t: r(l.t, true), bend: l.bend && l.bend * DEG };
}

const clampR = (v: number, r?: Range) => (r ? Math.max(r[0], Math.min(r[1], v)) : v);

/** Ajusta la pose a los límites articulares. */
export function clampPose(p: Pose): Pose {
  const angles = { ...p.angles }, swing = { ...p.swing }, twist = { ...p.twist };
  for (const b of BONES) {
    const l = jointLimits(b.id);
    if (!l) continue;
    let a = clampR(normAngle(angles[b.id]), l.a), s = clampR(normAngle(swing[b.id]), l.s);
    if (l.bend && Math.acos(Math.cos(a) * Math.cos(s)) > l.bend) {
      // Flexión total excesiva: reduce los dos ejes en proporción.
      let lo = 0, hi = 1;
      for (let i = 0; i < 20; i++) {
        const m = (lo + hi) / 2;
        if (Math.acos(Math.cos(a * m) * Math.cos(s * m)) > l.bend) hi = m; else lo = m;
      }
      a *= lo; s *= lo;
    }
    angles[b.id] = a; swing[b.id] = s;
    twist[b.id] = clampR(normAngle(twist[b.id] ?? 0), l.t);
  }
  return { ...p, angles, swing, twist };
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
  | "pistola_apuntar" | "pistola_dos" | "pistola_baja" | "pistola_alto" | "rifle_apuntar" | "rifle_guardia" | "katana_media" | "katana_alta" | "katana_corte" | "bate_listo" | "bate_hombro" | "mandoble_guardia" | "mandoble_hombro" | "mandoble_golpe"
  | "sable_guardia" | "sable_alta" | "sable_corte"
  | "herramienta_alzar" | "herramienta_golpe" | "herramienta_trabajar" | "herramienta_frente"
  | "guitarra_tocar" | "guitarra_rock" | "violin_tocar" | "trompeta_tocar" | "flauta_tocar" | "saxofon_tocar" | "microfono_cantar"
  | "bateria_tocar" | "tambor_tocar" | "maracas_tocar" | "pandereta_tocar" | "teclado_tocar";

export type PoseCategory = "basicas" | "lucha" | "pistola" | "rifle" | "katana" | "bate" | "mandoble" | "sable" | "herramienta" | "instrumento";

/** `for`: instrumentos con los que tiene sentido la pose (las de la categoría "instrumento"). */
export const POSE_PRESETS: { id: PosePresetId; label: string; cat?: PoseCategory; for?: string[]; spec: PoseSpec }[] = [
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
      spine: { s: 28 }, chest: { s: 8 }, neck: { w: -77, s: -10, t: 37 }, head: { w: -82, s: -22 },
      upperArmL: { s: 41, t: -5 }, forearmL: { w: 99, s: 29, t: 1 }, handL: { w: 96, s: 1 },
      upperArmR: { s: 39, t: -54 }, forearmR: { w: 107, s: 13, t: -2 }, handR: { w: 107, s: -3 },
      thighL: { w: 97, s: 105, t: -13 }, shinL: { w: 95, s: -138, t: -12 }, footL: { w: 91, s: 88 },
      thighR: { w: 85, s: 105, t: 21 }, shinR: { w: 80, s: -138, t: 22 }, footR: { w: 82, s: 88 },
    },
  },
  // ---------- Lucha ----------
  // Lado izquierdo (L) = el que queda hacia la cámara cuando el maniquí mira a la derecha: pierna y brazo adelantados.
  // La pelvis (torsión, ladeo e inclinación) y el torso giran en sentidos opuestos para dar dinamismo.
  {
    id: "karate", label: "Karate", cat: "lucha", spec: {
      spine: { s: 12, t: -8 }, chest: { t: -14 }, neck: { s: -10 }, head: { t: -2 }, upperArmL: { w: 98, s: 55 },
      forearmL: { s: 70 }, upperArmR: { w: 80, s: 20 }, forearmR: { s: 130 }, pelvis: { w: -84, s: 6, t: 28 },
      thighL: { w: 100, s: 60 }, shinL: { w: 92, s: -70 }, footL: { w: 92 }, thighR: { w: 86, s: -24 },
      shinR: { s: -32 },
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
      spine: { w: -95, s: 18 }, chest: { t: -12 }, neck: { w: -82, t: 9 }, head: { w: -89, s: -26 },
      upperArmL: { w: 169, s: 39, t: 3 }, forearmL: { w: 161, s: 81, t: 26 }, handL: { w: 81, s: -50 },
      upperArmR: { w: 28, s: 20, t: -1 }, forearmR: { w: 22, s: 60, t: 21 }, handR: { s: 17 },
      pelvis: { w: -84, t: 10 }, thighL: { w: 116, s: 42, t: 9 }, shinL: { w: 108, s: -58, t: -16 },
      footL: { w: 100, s: 73 }, thighR: { w: 61, s: 30, t: -18 }, shinR: { w: 69, s: -49, t: 16 },
      footR: { w: 94, s: 69 },
    },
  },
  {
    id: "sumo", label: "Sumo", cat: "lucha", spec: {
      spine: { w: -93, s: 16 }, chest: { t: -14 }, neck: { s: -16 }, upperArmL: { w: 118, s: 26 },
      forearmL: { w: 100, s: 22 }, upperArmR: { w: 79, s: 75, t: 22 }, forearmR: { w: 77, s: 10, t: 13 },
      handR: { w: 143, s: -50 }, pelvis: { w: -86, t: 12 }, thighL: { w: 152, s: 34, t: 43 },
      shinL: { w: 144, s: -64, t: -30 }, footL: { w: 119, s: 64 }, thighR: { w: 28, s: 30, t: -47 },
      shinR: { w: 36, s: -63, t: 30 }, footR: { w: 61, s: 63 },
    },
  },
  {
    id: "bestia", label: "Bestia", cat: "lucha", spec: {
      spine: { w: -92, s: 68 }, chest: { s: 20 }, neck: { s: -55 }, head: { s: -40 }, upperArmL: { w: 108, s: 88 },
      forearmL: { w: 108, s: -4 }, upperArmR: { w: 72, s: 82 }, forearmR: { w: 72, s: 4 }, pelvis: { s: 12, t: 6 },
      thighL: { w: 108, s: 30, t: 9 }, shinL: { w: 100, s: -42, t: -13 }, footL: { w: 100 },
      thighR: { w: 74, s: 24, t: -8 }, shinR: { w: 82, s: -37, t: 6 }, footR: { w: 97, s: 71 },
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
      spine: { s: 14, t: -10 }, chest: { t: -14 }, neck: { w: -99, s: -9, t: -16 }, head: { w: -89, s: -8 },
      upperArmL: { w: 76, s: 72, t: 1 }, forearmL: { w: 76, s: 1, t: -40 }, handL: { w: 1, s: -50 },
      upperArmR: { w: 103, s: 72, t: 9 }, forearmR: { w: 104, s: 1, t: 48 }, handR: { w: 29, s: 30 },
      pelvis: { w: -84, s: 8, t: -24 }, thighL: { w: 102, s: 58, t: 9 }, shinL: { w: 103, s: -63, t: -5 },
      footL: { w: 79, s: 69 }, thighR: { w: 83, s: -33, t: -38 }, shinR: { w: 83, s: -13, t: 30 },
      footR: { w: 108, s: 70 },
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
      pelvis: { w: -82, s: 10, t: 26 }, spine: { w: -98, s: 52 }, chest: { s: 10 }, neck: { s: -50 },
      thighL: { w: 102, s: 72 }, shinL: { s: 2 }, footL: { s: 30 }, thighR: { w: 80, s: 118 }, shinR: { s: -150 },
      // el brazo trasero va por fuera de la rodilla flexionada
      upperArmL: { w: 100, s: 18 }, forearmL: { w: 100, s: 0 }, upperArmR: { w: 60, s: 10 }, forearmR: { s: 120 },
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
      spine: { t: -8 }, chest: { t: -22 }, neck: { t: 16 }, head: { s: -4, t: 10 }, upperArmL: { w: 104, s: -4 },
      forearmL: { w: 104, s: 18 }, upperArmR: { w: 64, s: 60, t: -38 }, forearmR: { w: 70, s: 50, t: 5 },
      handR: { w: 54, s: -20, t: 12 }, pelvis: { w: -86, t: -18 }, thighL: { w: 97, s: 10 }, shinL: { s: -14 },
      thighR: { w: 86, s: -12 }, shinR: { s: -10 },
    },
  },
  {
    id: "pistola_dos", label: "Apuntar a dos manos", cat: "pistola", spec: {
      spine: { s: 8 }, chest: { t: -6 }, neck: { s: -8, t: 4 }, head: { s: -4 }, upperArmL: { w: 39, s: 75, t: -41 },
      forearmL: { w: 22, s: 19, t: 49 }, handL: { w: 89, s: -50 }, upperArmR: { w: 91, s: 64, t: 21 },
      forearmR: { w: 102, s: 61, t: 13 }, handR: { w: 78, s: -30, t: -10 }, pelvis: { w: -88, t: -6 },
      thighL: { w: 97, s: 14 }, shinL: { s: -24 }, thighR: { w: 84, s: -10 }, shinR: { s: -16 },
    },
  },
  {
    id: "pistola_baja", label: "Pistola baja", cat: "pistola", spec: {
      spine: { s: 6 }, chest: { t: -6 }, neck: { s: -6 }, upperArmL: { w: 260, s: 137, t: 20 },
      forearmL: { w: -71, s: -5, t: -5 }, handL: { w: -70, s: 26 }, upperArmR: { w: 94, s: 33, t: 27 },
      forearmR: { s: 43, t: -1 }, handR: { w: 80, s: -34, t: -25 }, pelvis: { w: -87, t: -8 },
      thighL: { w: 97, s: 10 }, shinL: { s: -18 }, thighR: { w: 84, s: -8 }, shinR: { s: -14 },
    },
  },
  {
    id: "pistola_alto", label: "Pistola en alto", cat: "pistola", spec: {
      spine: { s: -2 }, chest: { w: -92, t: -10 }, neck: { t: -14 }, head: { t: -10 }, upperArmL: { w: 106, s: -6 },
      forearmL: { w: 106, s: 14 }, upperArmR: { w: 88, s: 17, t: 35 }, forearmR: { w: 120, s: 141, t: 36 },
      handR: { w: 122, s: 30, t: 20 }, pelvis: { w: -84, t: -10 }, thighL: { w: 99, s: 4 }, shinL: { w: 91 },
      footL: { w: 91 }, thighR: { w: 84, s: -4 }, shinR: { s: -8 },
    },
  },
  {
    id: "rifle_apuntar", label: "Apuntar", cat: "rifle", spec: {
      spine: { s: 6, t: 10 }, chest: { t: 20 }, neck: { s: 6, t: -26 }, head: { s: 4, t: -12 },
      upperArmL: { w: 77, s: 88, t: 33 }, forearmL: { w: 75, s: 2, t: -1 }, handL: { w: 106, s: -15 },
      upperArmR: { w: 59, s: 64, t: 38 }, forearmR: { w: 76, s: 95, t: -8 }, handR: { w: 49, s: -34, t: -24 },
      pelvis: { w: -86, t: 20 }, thighL: { w: 98, s: 16 }, shinL: { s: -18 }, thighR: { w: 84, s: -14 },
      shinR: { s: -12 },
    },
  },
  {
    id: "rifle_guardia", label: "En guardia", cat: "rifle", spec: {
      spine: { s: 6, t: 10 }, chest: { t: 18 }, neck: { s: -4, t: -24 }, head: { t: -10 },
      upperArmL: { w: 81, s: 45, t: 87 }, forearmL: { w: 79, s: -2, t: 1 }, handL: { w: 82, s: 2 },
      upperArmR: { w: 76, s: 33, t: 47 }, forearmR: { w: 106, s: 75, t: -14 }, handR: { w: 78, s: -26, t: 7 },
      pelvis: { w: -87, t: 18 }, thighL: { w: 97, s: 10 }, shinL: { s: -16 }, thighR: { w: 84, s: -8 },
      shinR: { s: -14 },
    },
  },
  {
    id: "katana_media", label: "Guardia media", cat: "katana", spec: {
      spine: { s: 4 }, chest: { t: -4 }, neck: { s: -4 }, upperArmL: { w: 89, s: 26, t: -44 },
      forearmL: { w: 61, s: 66, t: 11 }, handL: { w: 113, s: -49 }, upperArmR: { w: 86, s: 32, t: -13 },
      forearmR: { w: 136, s: 44, t: 3 }, handR: { w: 136, s: -39 }, pelvis: { w: -88, t: 8 },
      thighL: { w: 96, s: -16 }, shinL: { s: -14 }, footL: { s: 95 }, thighR: { w: 86, s: 24 }, shinR: { s: -28 },
    },
  },
  {
    id: "katana_alta", label: "Guardia alta", cat: "katana", spec: {
      spine: { s: -2 }, neck: { s: -2 }, upperArmL: { w: 88, s: 128, t: -90 }, forearmL: { w: -62, s: 136 },
      handL: { w: -45, s: 9 }, upperArmR: { w: 91, s: 146, t: 22 }, forearmR: { w: 107, s: 21, t: -60 },
      handR: { w: 136, s: -29, t: 10 }, pelvis: { w: -88, t: 8 }, thighL: { w: 96, s: -16 }, shinL: { s: -14 },
      footL: { s: 95 }, thighR: { w: 86, s: 24 }, shinR: { s: -28 },
    },
  },
  {
    id: "katana_corte", label: "Corte", cat: "katana", spec: {
      spine: { s: 18 }, chest: { t: -6 }, neck: { s: -16 }, upperArmL: { w: 76, s: 51, t: -42 },
      forearmL: { w: 216, s: 108, t: 24 }, handL: { w: 136, s: 30 }, upperArmR: { w: 70, s: 70, t: -4 },
      forearmR: { w: 91, s: 35, t: -76 }, handR: { w: 54, s: -50, t: 25 }, pelvis: { w: -86, s: 8, t: 12 },
      thighL: { w: 96, s: -28 }, shinL: { s: -6 }, footL: { s: 100 }, thighR: { w: 86, s: 56 }, shinR: { s: -62 },
    },
  },
  {
    id: "bate_listo", label: "Listo para batear", cat: "bate", spec: {
      spine: { s: 12 }, chest: { t: -14 }, neck: { s: -10, t: -30 }, head: { t: -30 },
      upperArmL: { w: 73, s: 55, t: -77 }, forearmL: { w: 97, s: 93, t: -14 }, handL: { w: 48 },
      upperArmR: { w: 26, s: 24, t: -24 }, forearmR: { w: -3, s: 154, t: -65 }, handR: { w: -77, s: 6, t: -4 },
      pelvis: { w: -88, t: -6 }, thighL: { w: 106, s: 10 }, shinL: { w: 98, s: -24 }, footL: { w: 98 },
      thighR: { w: 76, s: 12 }, shinR: { w: 84, s: -26 }, footR: { w: 84 },
    },
  },
  {
    id: "bate_hombro", label: "Al hombro", cat: "bate", spec: {
      chest: { t: -4 }, neck: { t: 6 }, upperArmL: { w: 104, s: -4 }, forearmL: { w: 104, s: 18 },
      upperArmR: { w: 87, s: -11, t: -29 }, forearmR: { w: 26, s: 133, t: -57 }, handR: { w: -22, s: 30, t: -25 },
      pelvis: { w: -85, t: -6 }, thighL: { w: 97, s: -6 }, shinL: { s: -6 }, thighR: { w: 84, s: 8 },
      shinR: { s: -12 },
    },
  },
  {
    id: "mandoble_guardia", label: "Guardia", cat: "mandoble", spec: {
      spine: { s: 6 }, neck: { s: -6 }, upperArmL: { w: 88, s: 28, t: -40 }, forearmL: { w: 62, s: 53, t: -29 },
      handL: { w: -18, s: -50 }, upperArmR: { w: 90, s: 29, t: 23 }, forearmR: { w: 91, s: 67, t: -66 },
      handR: { w: 89, s: -38, t: 24 }, pelvis: { w: -88, t: 10 }, thighL: { w: 97, s: -20 }, shinL: { s: -12 },
      footL: { s: 95 }, thighR: { w: 86, s: 30 }, shinR: { s: -34 },
    },
  },
  {
    id: "mandoble_hombro", label: "Al hombro", cat: "mandoble", spec: {
      spine: { s: 4 }, chest: { t: -8 }, neck: { t: 8 }, upperArmL: { w: 256, s: 129, t: 6 },
      forearmL: { w: -58, s: 2, t: 12 }, handL: { w: -86, s: 24 }, upperArmR: { w: 86, s: 2, t: -31 },
      forearmR: { w: 25, s: 127, t: -71 }, handR: { w: 84, s: 30, t: 25 }, pelvis: { w: -86, t: -8 },
      thighL: { w: 97, s: -8 }, shinL: { s: -8 }, thighR: { w: 84, s: 10 }, shinR: { s: -14 },
    },
  },
  {
    id: "mandoble_golpe", label: "Golpe", cat: "mandoble", spec: {
      spine: { s: 24 }, chest: { t: -8 }, neck: { s: -20 }, upperArmL: { w: 82, s: 45, t: -44 },
      forearmL: { w: 36, s: 80, t: -2 }, handL: { w: 111, s: -50 }, upperArmR: { w: 247, s: 104, t: -17 },
      forearmR: { w: 226, s: -5, t: 90 }, handR: { w: 212, s: -50, t: 25 }, pelvis: { w: -85, s: 10, t: 14 },
      thighL: { w: 96, s: -30 }, footL: { s: 100 }, thighR: { w: 86, s: 62 }, shinR: { s: -66 },
    },
  },
  // ---------- Herramientas (cualquiera, en la mano derecha) ----------
  {
    id: "herramienta_alzar", label: "Alzar", cat: "herramienta", spec: {
      spine: { s: 4 }, chest: { t: -8 }, neck: { s: 4 }, upperArmR: { w: -14, s: 7, t: -69 },
      forearmR: { w: 21, s: 116, t: -43 }, handR: { w: 101, s: 30, t: -25 }, pelvis: { w: -88, t: -8 },
      thighL: { w: 96, s: 10 }, shinL: { s: -8 }, thighR: { w: 85, s: -6 }, shinR: { s: -6 },
    },
  },
  {
    id: "herramienta_golpe", label: "Golpear", cat: "herramienta", spec: {
      spine: { s: 16 }, chest: { t: -8 }, neck: { s: 12 }, head: { s: 10 }, upperArmL: { w: 76, s: 59, t: -17 },
      forearmL: { w: 73, s: 4, t: 1 }, handL: { w: 77, s: -4 }, upperArmR: { w: 109, s: 68, t: -2 },
      forearmR: { w: 113, s: 2, t: -37 }, handR: { w: 89, s: -50, t: 25 }, pelvis: { w: -88, t: -8 },
      thighL: { w: 96, s: 10 }, shinL: { s: -8 }, thighR: { w: 85, s: -6 }, shinR: { s: -6 },
    },
  },
  {
    id: "herramienta_trabajar", label: "Trabajar", cat: "herramienta", spec: {
      spine: { s: 8 }, chest: { t: -8 }, neck: { s: 14 }, upperArmL: { w: 110, s: 35, t: -4 },
      forearmL: { w: 30, s: 81, t: 17 }, handL: { w: 105, s: 11 }, upperArmR: { w: 33, s: 62, t: 4 },
      forearmR: { w: -90, s: 124, t: 90 }, handR: { w: 251, s: -50, t: 25 }, pelvis: { w: -88, t: -8 },
      thighL: { w: 96, s: 10 }, shinL: { s: -8 }, thighR: { w: 85, s: -6 }, shinR: { s: -6 },
    },
  },
  {
    id: "herramienta_frente", label: "Al frente", cat: "herramienta", spec: {
      spine: { s: 4 }, chest: { t: -8 }, upperArmR: { s: 60, t: -61 }, forearmR: { w: 129, s: 16, t: -86 },
      handR: { w: 163, s: -50, t: -25 }, pelvis: { w: -88, t: -8 }, thighL: { w: 96, s: 10 }, shinL: { s: -8 },
      thighR: { w: 85, s: -6 }, shinR: { s: -6 },
    },
  },
  // Instrumentos (las manos llegan al mástil, las teclas, la boquilla… de cada uno).
  {
    id: "guitarra_tocar", label: "Tocar", cat: "instrumento", for: ["guitarra", "guitarra_electrica", "bajo"], spec: {
      neck: { s: 14 }, head: { s: 8 }, upperArmL: { w: 116, s: 13, t: -29 }, forearmL: { w: 212, s: 36, t: 33 },
      handL: { w: -73, s: -50 }, upperArmR: { w: 83, s: 30, t: 14 }, forearmR: { w: 116, s: 48, t: 29 },
      handR: { w: 196, s: -50 },
    },
  },
  {
    id: "guitarra_rock", label: "Rockero", cat: "instrumento", for: ["guitarra", "guitarra_electrica", "bajo"], spec: {
      spine: { s: -10 }, chest: { s: -6 }, neck: { s: -6 }, head: { s: -14 }, upperArmL: { w: 117, s: 8, t: 22 },
      forearmL: { w: 163, s: 92, t: -28 }, handL: { w: 238, s: -49 }, upperArmR: { w: 71, s: 17, t: -29 },
      forearmR: { w: 113, s: 16, t: 11 }, handR: { w: 169, s: 1 }, thighL: { w: 100, s: 8 }, shinL: { w: 92, s: -8 },
      footL: { w: 92 }, thighR: { w: 80, s: -6 }, shinR: { w: 88 }, footR: { w: 88 },
    },
  },
  {
    id: "violin_tocar", label: "Tocar", cat: "instrumento", for: ["violin"], spec: {
      neck: { s: 10, t: -20 }, head: { w: -98, s: 6 }, upperArmL: { w: 121, s: 58, t: -42 },
      forearmL: { w: 176, s: 6, t: 26 }, handL: { w: 206, s: -37 }, upperArmR: { w: 31, s: 39, t: 46 },
      forearmR: { w: -87, s: 36, t: -73 }, handR: { w: -91, s: -25, t: -3 },
    },
  },
  {
    id: "trompeta_tocar", label: "Tocar", cat: "instrumento", for: ["trompeta"], spec: {
      neck: { s: -4 }, upperArmL: { w: 111, s: 57, t: -17 }, forearmL: { w: 148, s: 99, t: -5 },
      handL: { w: 170, s: -2 }, upperArmR: { w: -18, s: 83, t: 6 }, forearmR: { w: -93, s: 16, t: 4 },
      handR: { w: 236, s: 15 },
    },
  },
  {
    id: "flauta_tocar", label: "Tocar", cat: "instrumento", for: ["flauta"], spec: {
      neck: { t: -14 }, head: { w: -96, t: -8 }, upperArmL: { w: 62, s: 63, t: -42 },
      forearmL: { w: -39, s: 52, t: -6 }, handL: { w: -46, s: -19 }, upperArmR: { w: 35, s: 52, t: -2 },
      forearmR: { w: -6, s: 24, t: -9 }, handR: { w: -56, s: -24 },
    },
  },
  {
    id: "saxofon_tocar", label: "Tocar", cat: "instrumento", for: ["saxofon"], spec: {
      neck: { s: 6 }, upperArmL: { w: 100, s: 33, t: -32 }, forearmL: { w: 9, s: 69, t: 20 },
      handL: { w: -22, s: -40 }, upperArmR: { w: 65, s: 18, t: 90 }, forearmR: { w: -4, s: 37, t: -18 },
      handR: { w: 76, s: 28 },
    },
  },
  {
    id: "microfono_cantar", label: "Cantar", cat: "instrumento", for: ["microfono"], spec: {
      neck: { s: -6 }, head: { s: -6 }, upperArmL: { w: 108, s: 15, t: 3 }, forearmL: { w: 95, s: 1, t: 3 },
      handL: { w: 144, s: -50 }, upperArmR: { w: 95, s: 37, t: 29 }, forearmR: { w: 18, s: 109, t: -66 },
      handR: { w: -53, s: 14, t: -2 },
    },
  },
  {
    id: "bateria_tocar", label: "Tocar", cat: "instrumento", for: ["bateria"], spec: {
      spine: { s: 6 }, neck: { s: 10 }, upperArmL: { w: 130, s: -18, t: 35 }, forearmL: { w: 170, s: 131, t: -59 },
      handL: { w: 245, s: 10, t: -25 }, upperArmR: { w: 67, s: 126, t: 38 }, forearmR: { w: 16, s: 120, t: 45 },
      handR: { w: 10, s: -15, t: 19 }, thighL: { w: 92, s: 88 }, shinL: { s: -88 }, thighR: { w: 88, s: 88 },
      shinR: { s: -88 },
    },
  },
  {
    id: "tambor_tocar", label: "Tocar", cat: "instrumento", for: ["tambor"], spec: {
      neck: { s: 16 }, head: { s: 10 }, upperArmL: { w: 138, s: -3, t: -54 }, forearmL: { w: -72, s: 53, t: -9 },
      handL: { w: -59, s: -42, t: 8 }, upperArmR: { w: 52, s: -8, t: 80 }, forearmR: { w: -84, s: 25, t: -2 },
      handR: { w: 265, s: -13, t: 22 },
    },
  },
  {
    id: "maracas_tocar", label: "Agitar", cat: "instrumento", for: ["maracas"], spec: {
      upperArmL: { w: 134, s: 51, t: 73 }, forearmL: { w: 48, s: 18, t: -5 }, handL: { w: 123, s: 22, t: -25 },
      upperArmR: { w: 51, s: 40, t: -38 }, forearmR: { w: 137, s: 51, t: 6 }, handR: { w: 116, s: 1, t: 25 },
      thighL: { w: 98 }, thighR: { w: 82 },
    },
  },
  {
    id: "pandereta_tocar", label: "Tocar", cat: "instrumento", for: ["pandereta"], spec: {
      neck: { s: -4, t: -10 }, upperArmL: { w: 179, s: 23, t: 42 }, forearmL: { w: 202, s: 117, t: 61 },
      handL: { w: 241, s: -50 }, upperArmR: { w: 67, s: 65, t: 56 }, forearmR: { w: -28, s: 64, t: 12 },
      handR: { w: -53, s: 10 },
    },
  },
  {
    id: "teclado_tocar", label: "Tocar", cat: "instrumento", for: ["teclado"], spec: {
      spine: { s: 6 }, neck: { s: 20 }, head: { s: 12 }, upperArmL: { w: 120, s: 11, t: -21 },
      forearmL: { w: -8, s: 80, t: -26 }, handL: { w: 67, s: 30 }, upperArmR: { w: 63, s: 10, t: 24 },
      forearmR: { w: 27, s: 96, t: 28 }, handR: { w: 100, s: -50 },
    },
  },
];

// Espada láser: el mango se agarra igual que el de la katana (a dos manos), así que comparte sus guardias.
for (const [id, from, label] of [
  ["sable_guardia", "katana_media", "Guardia media"], ["sable_alta", "katana_alta", "Guardia alta"], ["sable_corte", "katana_corte", "Corte"],
] as const) POSE_PRESETS.push({ id, label, cat: "sable", spec: POSE_PRESETS.find((p) => p.id === from)!.spec });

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
  // Siempre dentro de los límites articulares.
  const c = clampPose({ x: 0, y: 0, yaw: 0, pitch: 0, rotation: 0, angles, swing, twist });
  return { angles: c.angles, swing: c.swing, twist: c.twist };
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
