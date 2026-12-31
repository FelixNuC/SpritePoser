// Maniquí de mano: antebrazo, palma y cinco dedos con tres falanges cada uno.
// Misma convención que el maniquí humanoide: cada hueso tiene un ángulo en el plano de la palma (a, abrir/cerrar
// los dedos), un giro hacia la palma (s, flexionar; la palma mira a la cámara, -Z) y una torsión (t).
// Las posiciones se resuelven en espacio de vista (píxeles del sprite), como `solve` en model.ts.

import {
  apply, defaultCamera, mul, normAngle, orientMatrix, projectPoint, rotX, rotY, rotZ,
  type Camera, type Mat3, type Pose, type Vec3,
} from "./model";
import { penetration, type Cap } from "./collision";

export type FingerId = "thumb" | "index" | "middle" | "ring" | "pinky";
export type HandBoneId =
  | "forearm" | "palm"
  | `${FingerId}1` | `${FingerId}2` | `${FingerId}3`;

export const FINGERS: { id: FingerId; label: string }[] = [
  { id: "thumb", label: "Pulgar" },
  { id: "index", label: "Índice" },
  { id: "middle", label: "Corazón" },
  { id: "ring", label: "Anular" },
  { id: "pinky", label: "Meñique" },
];

type HandBoneDef = {
  id: HandBoneId;
  label: string;
  parent: HandBoneId | null;
  /** Origen en el marco del padre (x a lo largo, y de lado, z hacia el dorso), en unidades de mano; null = al final del padre. */
  offset?: [number, number, number];
  len: number; r0: number; r1: number;
  depth?: number; // sección aplanada (palma, antebrazo)
  restA: number; restS: number; restT?: number; // grados, locales
  /** Límites locales (grados): a, s, t. */
  lim: { a: [number, number]; s: [number, number]; t: [number, number] };
};

// Unidades: 1 ≈ de la muñeca a la punta del dedo corazón. Mano derecha con la palma hacia la cámara:
// el pulgar queda a la izquierda de la pantalla (-Y).
const F = (id: FingerId, label: string, base: [number, number, number], dir: number, lens: number[], r: number, thumb = false): HandBoneDef[] => {
  const k = [1, 0.9, 0.8, 0.7];
  return [1, 2, 3].map((n) => ({
    id: `${id}${n}` as HandBoneId,
    label: `${label} ${n === 1 ? "(base)" : n === 2 ? "(medio)" : "(punta)"}`,
    parent: n === 1 ? "palm" : (`${id}${n - 1}` as HandBoneId),
    offset: n === 1 ? base : undefined,
    len: lens[n - 1], r0: r * k[n - 1], r1: r * k[n],
    restA: n === 1 ? dir : 0,
    restS: thumb ? [28, 8, 6][n - 1] : [4, 6, 4][n - 1],
    restT: thumb && n === 1 ? -55 : 0,
    lim: thumb
      ? [
        { a: [-55, 30], s: [-25, 70], t: [-90, -20] },
        { a: [-12, 12], s: [-10, 65], t: [-15, 15] },
        { a: [-8, 8], s: [-20, 85], t: [-10, 10] },
      ][n - 1] as HandBoneDef["lim"]
      : [
        { a: [dir - 20, dir + 20], s: [-30, 92], t: [-12, 12] },
        { a: [-4, 4], s: [0, 110], t: [-6, 6] },
        { a: [-4, 4], s: [-5, 85], t: [-6, 6] },
      ][n - 1] as HandBoneDef["lim"],
  }));
};

export const HAND_BONES: HandBoneDef[] = [
  { id: "forearm", label: "Antebrazo", parent: null, len: 0.3, r0: 0.15, r1: 0.13, depth: 0.72, restA: 180, restS: 0, lim: { a: [180, 180], s: [0, 0], t: [0, 0] } },
  { id: "palm", label: "Muñeca", parent: null, len: 0.44, r0: 0.15, r1: 0.18, depth: 0.42, restA: 0, restS: 0, lim: { a: [-25, 35], s: [-70, 80], t: [-80, 80] } },
  ...F("thumb", "Pulgar", [0.07, -0.1, -0.035], -48, [0.19, 0.13, 0.1], 0.062, true),
  ...F("index", "Índice", [0.43, -0.125, 0], -5, [0.2, 0.12, 0.095], 0.047),
  ...F("middle", "Corazón", [0.45, -0.04, 0], -1, [0.22, 0.135, 0.1], 0.048),
  ...F("ring", "Anular", [0.43, 0.045, 0], 3, [0.205, 0.125, 0.095], 0.046),
  ...F("pinky", "Meñique", [0.39, 0.125, 0], 8, [0.165, 0.1, 0.085], 0.041),
];
export const HAND_BONE_BY_ID = Object.fromEntries(HAND_BONES.map((b) => [b.id, b])) as Record<HandBoneId, HandBoneDef>;

export type HandPose = {
  angles: Record<HandBoneId, number>;
  swing: Record<HandBoneId, number>;
  twist: Record<HandBoneId, number>;
};
export type HandSettings = {
  size: number; // tamaño en el marco
  width: number; // grosor de palma y dedos
  fingers: number; // longitud de los dedos
  left: boolean; // mano izquierda (reflejo)
};
export const defaultHandSettings = (): HandSettings => ({ size: 1, width: 1, fingers: 1, left: false });

const DEG = Math.PI / 180;

export function defaultHandPose(): HandPose {
  const angles = {} as HandPose["angles"], swing = {} as HandPose["swing"], twist = {} as HandPose["twist"];
  for (const b of HAND_BONES) { angles[b.id] = b.restA * DEG; swing[b.id] = b.restS * DEG; twist[b.id] = (b.restT ?? 0) * DEG; }
  return { angles, swing, twist };
}

export function clampHand(p: HandPose): HandPose {
  const angles = { ...p.angles }, swing = { ...p.swing }, twist = { ...p.twist };
  const c = (v: number, r: [number, number]) => Math.max(r[0] * DEG, Math.min(r[1] * DEG, v));
  for (const b of HAND_BONES) {
    if (b.id === "forearm") continue;
    angles[b.id] = c(normAngle(angles[b.id]), b.lim.a);
    swing[b.id] = c(normAngle(swing[b.id]), b.lim.s);
    twist[b.id] = c(normAngle(twist[b.id]), b.lim.t);
  }
  return { angles, swing, twist };
}

export type SolvedHandBone = {
  id: HandBoneId; start: Vec3; end: Vec3; frame: Mat3; axisAngle: Vec3; axisSwing: Vec3; r0: number; r1: number;
};
export type HandSkeleton = { root: Vec3; bones: Record<HandBoneId, SolvedHandBone>; scale: number };

export const handScale = (resolution: number, s: HandSettings) => resolution * 0.62 * s.size;

/** Posición por defecto: la muñeca algo por debajo del centro del marco. */
export function defaultHandPlacement(resolution: number): Pick<Pose, "x" | "y" | "z" | "yaw" | "pitch" | "rotation"> {
  return { x: resolution / 2, y: resolution * 0.78, z: 0, yaw: 0, pitch: 0, rotation: 0 };
}

export function solveHand(place: Pose, hp: HandPose, s: HandSettings, resolution: number, cam: Camera = defaultCamera()): HandSkeleton {
  const scale = handScale(resolution, s);
  const root = projectPoint(cam, { x: place.x, y: place.y, z: place.z ?? 0 }, resolution);
  // Mano izquierda: reflejo en el lado de la mano (Y local).
  const mirror: Mat3 = s.left ? [1, 0, 0, 0, -1, 0, 0, 0, 1] : [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const rootFrame = mul(orientMatrix(cam), mul(orientMatrix(place), mul(rotZ(-Math.PI / 2), mirror)));
  const bones = {} as Record<HandBoneId, SolvedHandBone>;
  for (const b of HAND_BONES) {
    const parent = b.parent ? bones[b.parent] : null;
    const pFrame = parent ? parent.frame : rootFrame;
    const mid = mul(pFrame, rotZ(hp.angles[b.id]));
    const frame = mul(mid, mul(rotY(hp.swing[b.id]), rotX(hp.twist[b.id])));
    const isFinger = b.id !== "palm" && b.id !== "forearm";
    const len = b.len * scale * (isFinger ? s.fingers : 1);
    let start: Vec3;
    if (!parent) start = root;
    else if (b.offset) {
      const o = apply(pFrame, { x: b.offset[0], y: b.offset[1] * s.width, z: b.offset[2] });
      start = { x: parent.start.x + o.x * scale, y: parent.start.y + o.y * scale, z: parent.start.z + o.z * scale };
    } else start = parent.end;
    const dir = apply(frame, { x: 1, y: 0, z: 0 });
    bones[b.id] = {
      id: b.id, start, frame,
      end: { x: start.x + dir.x * len, y: start.y + dir.y * len, z: start.z + dir.z * len },
      axisAngle: apply(pFrame, { x: 0, y: 0, z: 1 }), axisSwing: apply(mid, { x: 0, y: 1, z: 0 }),
      r0: b.r0 * scale * s.width, r1: b.r1 * scale * s.width,
    };
  }
  return { root, bones, scale };
}

// ---------- Geometría para dibujar ----------
export type HandPrim = { a: Vec3; b: Vec3; r0: number; r1: number; group: number; far: boolean; ell?: { lat: Vec3; fwd: Vec3; depth: number } };

/** Cápsulas de la mano. Cada dedo es un grupo (se marca su contorno sobre la palma). */
export function handPrims(sk: HandSkeleton): HandPrim[] {
  const out: HandPrim[] = [];
  const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
  const flat = (id: HandBoneId, depth: number) => ({
    lat: apply(sk.bones[id].frame, { x: 0, y: 1, z: 0 }), fwd: apply(sk.bones[id].frame, { x: 0, y: 0, z: 1 }), depth,
  });
  const fa = sk.bones.forearm, pm = sk.bones.palm;
  out.push({ a: fa.start, b: fa.end, r0: fa.r0, r1: fa.r1, group: 1, far: false, ell: flat("forearm", 0.72) });
  // Palma: bloque aplanado entre la muñeca y los nudillos (sin sobresalir de ellos).
  out.push({ a: lerp(pm.start, pm.end, 0.14), b: lerp(pm.start, pm.end, 0.6), r0: pm.r0, r1: pm.r1, group: 2, far: false, ell: flat("palm", 0.42) });
  FINGERS.forEach((f, i) => {
    for (const n of [1, 2, 3]) {
      const b = sk.bones[`${f.id}${n}` as HandBoneId];
      out.push({ a: b.start, b: b.end, r0: b.r0, r1: b.r1, group: 3 + i, far: false });
    }
  });
  return out;
}

// ---------- Interacción ----------
/** Articulaciones que se pueden arrastrar: la muñeca (rombo) y el final de cada falange. */
export const HAND_HANDLES: { id: HandBoneId; joy?: boolean; label: string }[] = [
  { id: "palm", joy: true, label: "Muñeca" },
  ...FINGERS.flatMap((f) => [1, 2, 3].map((n) => ({ id: `${f.id}${n}` as HandBoneId, label: HAND_BONE_BY_ID[`${f.id}${n}` as HandBoneId].label }))),
];

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

/**
 * Gira `id` para acercar `effector` al punto de pantalla (mx, my), en un eje: "angle" (abrir/cerrar, en el plano
 * de la palma) o "swing" (flexionar hacia la palma).
 */
export function rotateHandToward(hp: HandPose, sk: HandSkeleton, id: HandBoneId, effector: Vec3, mx: number, my: number, axis: "angle" | "swing", mirrored = false): HandPose {
  const b = sk.bones[id];
  const useAngle = axis === "angle";
  const A = useAngle ? b.axisAngle : b.axisSwing;
  const pz = Math.abs(A.z) > 0.12 ? effector.z - (A.x * (mx - effector.x) + A.y * (my - effector.y)) / A.z : effector.z;
  const proj = (v: Vec3) => { const k = dot(v, A); return { x: v.x - A.x * k, y: v.y - A.y * k, z: v.z - A.z * k }; };
  const e = proj(sub(effector, b.start)), t = proj(sub({ x: mx, y: my, z: pz }, b.start));
  if (Math.hypot(e.x, e.y, e.z) < 1e-6 || Math.hypot(t.x, t.y, t.z) < 1e-6) return hp;
  // En la mano izquierda (marco reflejado) los giros locales tienen el sentido contrario.
  const delta = Math.atan2(dot(A, cross(e, t)), dot(e, t)) * (mirrored ? -1 : 1);
  return useAngle
    ? { ...hp, angles: { ...hp.angles, [id]: normAngle(hp.angles[id] + delta) } }
    : { ...hp, swing: { ...hp.swing, [id]: normAngle(hp.swing[id] + delta) } };
}

/** Ejes que se usan al arrastrar: los dedos se flexionan (Shift: se abren); el pulgar usa los dos. */
export const dragAxes = (id: HandBoneId, shift: boolean): ("angle" | "swing")[] =>
  id === "palm" ? ["angle", "swing"] : id.startsWith("thumb") ? ["swing", "angle"] : shift ? ["angle"] : ["swing"];

/** Cadena de un dedo hasta la falange `id` (de la base a la punta). */
export const fingerChain = (id: HandBoneId): HandBoneId[] => {
  const f = id.slice(0, -1), n = Number(id.slice(-1));
  return [1, 2, 3].filter((k) => k <= n).map((k) => `${f}${k}` as HandBoneId);
};

// ---------- Hitbox de la mano ----------
function handCaps(sk: HandSkeleton): Record<string, Cap> {
  const caps: Record<string, Cap> = {};
  const pm = sk.bones.palm;
  const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
  caps.palm = {
    id: "palm", a: lerp(pm.start, pm.end, 0.14), b: lerp(pm.start, pm.end, 0.5), r0: pm.r0 * 0.9, r1: pm.r1 * 0.85,
    lat: apply(pm.frame, { x: 0, y: 1, z: 0 }), fwd: apply(pm.frame, { x: 0, y: 0, z: 1 }), depth: 0.42,
  };
  for (const f of FINGERS) for (const n of [1, 2, 3]) {
    const b = sk.bones[`${f.id}${n}` as HandBoneId];
    // La falange de la base empieza dentro de la palma: solo cuenta su mitad exterior.
    const a = n === 1 ? lerp(b.start, b.end, 0.45) : b.start;
    caps[`${f.id}${n}`] = { id: `${f.id}${n}`, a, b: b.end, r0: b.r0, r1: b.r1 };
  }
  return caps;
}
/** Pares comprobados: las falanges contra la palma y cada dedo contra los demás. */
const HAND_PAIRS: [string, string][] = (() => {
  const pairs: [string, string][] = [];
  const ids = FINGERS.map((f) => f.id);
  ids.forEach((f, i) => {
    for (const n of [2, 3]) pairs.push([`${f}${n}`, "palm"]);
    for (const g of ids.slice(i + 1)) for (const n of [1, 2, 3]) for (const m of [1, 2, 3]) pairs.push([`${f}${n}`, `${g}${m}`]);
  });
  return pairs;
})();

/** Peor solape entre partes de la mano (en unidades de mano; ≤ 0 = sin atravesar). */
export function handCollision(sk: HandSkeleton): number {
  const caps = handCaps(sk);
  let worst = -Infinity;
  for (const [p, q] of HAND_PAIRS) worst = Math.max(worst, penetration(caps[p], caps[q]), penetration(caps[q], caps[p]));
  return worst / sk.scale;
}

/** Igual que constrainStep del humanoide: el dedo se detiene al tocar otra parte de la mano. */
export function constrainHandStep(prev: HandPose, next: HandPose, solveFn: (h: HandPose) => HandSkeleton): HandPose {
  const before = Math.max(0.003, handCollision(solveFn(prev)));
  if (handCollision(solveFn(next)) <= before) return next;
  const lerpP = (t: number): HandPose => {
    const m = (x: Record<HandBoneId, number>, y: Record<HandBoneId, number>) =>
      Object.fromEntries(HAND_BONES.map((b) => [b.id, x[b.id] + normAngle(y[b.id] - x[b.id]) * t])) as Record<HandBoneId, number>;
    return { angles: m(prev.angles, next.angles), swing: m(prev.swing, next.swing), twist: m(prev.twist, next.twist) };
  };
  let lo = 0, hi = 1;
  for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; if (handCollision(solveFn(lerpP(mid))) <= before) lo = mid; else hi = mid; }
  return lo > 0 ? lerpP(lo) : prev;
}

// ---------- Poses de la mano ----------
// Por dedo: [base, medio, punta] de flexión (s) en grados; opcionalmente apertura (a) de la base.
type FingerSpec = { s: [number, number, number]; a?: number; t?: number };
type HandSpec = Partial<Record<FingerId, FingerSpec>> & { wrist?: { a?: number; s?: number; t?: number } };

const CURL: FingerSpec = { s: [88, 100, 62] };
const STRAIGHT: FingerSpec = { s: [0, 2, 2] };
const FIST_THUMB: FingerSpec = { s: [55, 40, 30], a: 22, t: -60 };

export type HandPoseId = "abierta" | "relajada" | "puno" | "senalar" | "pulgar" | "paz" | "ok" | "garra" | "pinza" | "agarre" | "rock" | "llamar";

export const HAND_POSES: { id: HandPoseId; label: string; spec: HandSpec }[] = [
  { id: "abierta", label: "Abierta", spec: { index: { s: [0, 2, 2], a: -10 }, middle: { s: [0, 2, 2] }, ring: { s: [0, 2, 2], a: 8 }, pinky: { s: [0, 2, 2], a: 18 }, thumb: { s: [10, 4, 4], a: -50, t: -50 } } },
  { id: "relajada", label: "Relajada", spec: { index: { s: [14, 22, 12] }, middle: { s: [18, 28, 14] }, ring: { s: [22, 32, 16] }, pinky: { s: [26, 36, 18] }, thumb: { s: [30, 12, 10], a: -36, t: -55 }, wrist: { s: -8 } } },
  { id: "puno", label: "Puño", spec: { index: CURL, middle: CURL, ring: CURL, pinky: CURL, thumb: FIST_THUMB } },
  { id: "senalar", label: "Señalar", spec: { index: STRAIGHT, middle: CURL, ring: CURL, pinky: CURL, thumb: FIST_THUMB } },
  { id: "pulgar", label: "Pulgar arriba", spec: { index: CURL, middle: CURL, ring: CURL, pinky: CURL, thumb: { s: [-15, 0, -5], a: -8, t: -80 } } },
  { id: "paz", label: "Paz (V)", spec: { index: { s: [0, 2, 2], a: -14 }, middle: { s: [0, 2, 2], a: 10 }, ring: CURL, pinky: CURL, thumb: FIST_THUMB } },
  // OK y pinza: la punta del pulgar toca la del índice (ajustado con IK 3D).
  { id: "ok", label: "OK", spec: { index: { s: [54, 66, 38], a: -3 }, middle: { s: [6, 6, 4], a: 2 }, ring: { s: [8, 8, 6], a: 9 }, pinky: { s: [10, 10, 8], a: 18 }, thumb: { s: [46, 17, 14], a: 8, t: -74 } } },
  { id: "garra", label: "Garra", spec: { index: { s: [20, 72, 62], a: -12 }, middle: { s: [20, 72, 62] }, ring: { s: [20, 72, 62], a: 9 }, pinky: { s: [20, 72, 62], a: 18 }, thumb: { s: [20, 40, 40], a: -42, t: -55 } } },
  { id: "pinza", label: "Pinza", spec: { index: { s: [62, 41, 33], a: -5 }, middle: { s: [45, 55, 30] }, ring: { s: [55, 60, 32] }, pinky: { s: [62, 66, 36] }, thumb: { s: [44, 5, 3], a: 0, t: -64 } } },
  { id: "agarre", label: "Agarrar", spec: { index: { s: [58, 62, 34] }, middle: { s: [60, 64, 34] }, ring: { s: [62, 66, 36] }, pinky: { s: [64, 68, 38] }, thumb: { s: [56, 18, 14], a: 6, t: -64 } } },
  { id: "rock", label: "Cuernos", spec: { index: STRAIGHT, middle: CURL, ring: CURL, pinky: { s: [0, 2, 2], a: 16 }, thumb: FIST_THUMB } },
  { id: "llamar", label: "Ven aquí", spec: { index: { s: [30, 85, 60] }, middle: CURL, ring: CURL, pinky: CURL, thumb: FIST_THUMB, wrist: { s: -20 } } },
];

export function handPreset(id: HandPoseId): HandPose {
  const spec = HAND_POSES.find((p) => p.id === id)!.spec;
  const hp = defaultHandPose();
  for (const f of FINGERS) {
    const fs = spec[f.id];
    if (!fs) continue;
    [1, 2, 3].forEach((n, i) => {
      const bid = `${f.id}${n}` as HandBoneId;
      hp.swing[bid] = fs.s[i] * DEG;
      if (n === 1 && fs.a !== undefined) hp.angles[bid] = fs.a * DEG;
      if (n === 1 && fs.t !== undefined) hp.twist[bid] = fs.t * DEG;
    });
  }
  if (spec.wrist) {
    if (spec.wrist.a !== undefined) hp.angles.palm = spec.wrist.a * DEG;
    if (spec.wrist.s !== undefined) hp.swing.palm = spec.wrist.s * DEG;
    if (spec.wrist.t !== undefined) hp.twist.palm = spec.wrist.t * DEG;
  }
  return clampHand(hp);
}
