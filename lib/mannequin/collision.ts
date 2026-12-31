// Hitbox del maniquí: cápsulas simplificadas del cuerpo (y de las armas contundentes) para evitar que
// una parte atraviese a otra. Se permite un pequeño solape (la piel "se aprieta"), pero no atravesar.
// Las armas cortantes (katana, mandoble, espada láser) no colisionan: tiene sentido que puedan atravesar.

import { BONE_BY_ID, apply, solve, type BodySettings, type BoneId, type Camera, type Pose, type PresetId, type Skeleton, type Vec3 } from "./model";
import { buildEquipment, heldItem, type ItemId, type Outfit } from "./equipment";

export type Cap = {
  id: string;
  a: Vec3; b: Vec3; r0: number; r1: number;
  /** Sección elíptica: radio r en `lat` y r·depth en `fwd`. */
  lat?: Vec3; fwd?: Vec3; depth?: number;
};

/** Solape permitido, como fracción del radio menor de las dos piezas. */
const TOLERANCE = 0.3;
/** Las armas que cortan pueden atravesar el cuerpo. */
const CUTTING: ItemId[] = ["katana", "mandoble", "sable", "hacha"];

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

/** Cápsula de un hueso, recortada al tramo [t0, t1]. */
function boneCap(sk: Skeleton, id: BoneId, t0 = 0, t1 = 1, key: string = id): Cap {
  const b = sk.bones[id];
  const def = BONE_BY_ID[id];
  let a = b.start, e = b.end;
  if (def.inset) {
    const len = Math.hypot(e.x - a.x, e.y - a.y, e.z - a.z) || 1;
    const r = Math.min(b.r0, len / 2);
    const u = { x: (e.x - a.x) / len, y: (e.y - a.y) / len, z: (e.z - a.z) / len };
    a = { x: a.x + u.x * r, y: a.y + u.y * r, z: a.z + u.z * r };
    e = { x: e.x - u.x * r, y: e.y - u.y * r, z: e.z - u.z * r };
  }
  const cap: Cap = {
    id: key, a: lerp(a, e, t0), b: lerp(a, e, t1),
    r0: b.r0 + (b.r1 - b.r0) * t0, r1: b.r0 + (b.r1 - b.r0) * t1,
  };
  if (def.depth && def.depth !== 1) {
    cap.lat = apply(b.frame, { x: 0, y: 1, z: 0 });
    cap.fwd = apply(b.frame, { x: 0, y: 0, z: 1 });
    cap.depth = def.depth;
  }
  return cap;
}

/**
 * Cuánto penetra la cápsula `p` (sondeada en varios puntos) en la cápsula `q`, en píxeles.
 * Negativo = separadas. La sección de `q` puede ser elíptica.
 */
export function penetration(p: Cap, q: Cap, samples = 7): number {
  const qa = q.a, qd = sub(q.b, q.a), ql2 = dot(qd, qd);
  let worst = -Infinity;
  for (let i = 0; i < samples; i++) {
    const t = samples === 1 ? 0.5 : i / (samples - 1);
    const pt = lerp(p.a, p.b, t);
    const pr = p.r0 + (p.r1 - p.r0) * t;
    const u = ql2 > 1e-9 ? Math.max(0, Math.min(1, dot(sub(pt, qa), qd) / ql2)) : 0;
    const c = lerp(qa, q.b, u);
    const v = sub(pt, c);
    const d = Math.hypot(v.x, v.y, v.z);
    let qr = q.r0 + (q.r1 - q.r0) * u;
    if (q.lat && q.fwd && q.depth) {
      // Radio de la elipse en la dirección perpendicular al eje (los extremos, como un elipsoide).
      const cl = dot(v, q.lat), cf = dot(v, q.fwd), m = Math.hypot(cl, cf);
      qr = m > 1e-6 ? (qr * q.depth) / Math.sqrt((q.depth * cl / m) ** 2 + (cf / m) ** 2) : qr * q.depth;
    }
    const pen = pr + qr - d - TOLERANCE * Math.min(pr, qr);
    if (pen > worst) worst = pen;
  }
  return worst;
}

const SIDES = ["L", "R"] as const;
type Side = (typeof SIDES)[number];
const other = (s: Side): Side => (s === "L" ? "R" : "L");

function bodyCaps(sk: Skeleton) {
  const c: Record<string, Cap> = {
    spine: boneCap(sk, "spine"),
    chest: boneCap(sk, "chest"),
    neck: boneCap(sk, "neck"),
    head: boneCap(sk, "head"),
  };
  for (const s of SIDES) {
    // El tramo del brazo y del muslo junto a su articulación se solapa siempre con el tronco: no cuenta.
    c[`upperArm${s}`] = boneCap(sk, `upperArm${s}`, 0.42, 1);
    c[`forearm${s}`] = boneCap(sk, `forearm${s}`, 0.12, 1);
    c[`hand${s}`] = boneCap(sk, `hand${s}`);
    c[`thigh${s}`] = boneCap(sk, `thigh${s}`, 0.4, 1);
    c[`thighFull${s}`] = boneCap(sk, `thigh${s}`, 0.18, 1);
    c[`shin${s}`] = boneCap(sk, `shin${s}`, 0.1, 1);
    c[`foot${s}`] = boneCap(sk, `foot${s}`);
  }
  sk.bust.forEach((v, i) => { c[`bust${i}`] = { id: `bust${i}`, a: v.center, b: v.center, r0: v.r * 0.85, r1: v.r * 0.85 }; });
  return c;
}

/** Pares (sonda, obstáculo) que se comprueban. */
const PAIRS: [string, string][] = (() => {
  const pairs: [string, string][] = [];
  const torso = ["spine", "chest", "head", "bust0", "bust1"];
  for (const s of SIDES) {
    const o = other(s);
    const arm = [`upperArm${s}`, `forearm${s}`, `hand${s}`];
    for (const p of arm) {
      for (const q of torso) pairs.push([p, q]);
      pairs.push([p, "neck"]);
      for (const q of [`thighFull${s}`, `thighFull${o}`, `shin${s}`, `shin${o}`, `foot${s}`, `foot${o}`]) pairs.push([p, q]);
    }
    // Brazo contra el otro brazo (cada par una sola vez). Las manos sí pueden juntarse (agarrar un arma).
    if (s === "L") for (const p of arm) for (const q of [`upperArm${o}`, `forearm${o}`, `hand${o}`]) {
      if (!(p === `hand${s}` && q === `hand${o}`)) pairs.push([p, q]);
    }
    // Piernas: contra la otra pierna y contra el tronco.
    const leg = [`thigh${s}`, `shin${s}`, `foot${s}`];
    if (s === "L") for (const p of leg) for (const q of [`thigh${o}`, `shin${o}`, `foot${o}`]) pairs.push([p, q]);
    for (const p of [`shin${s}`, `foot${s}`]) for (const q of torso) pairs.push([p, q]);
    pairs.push([`thigh${s}`, "chest"], [`thigh${s}`, "head"]);
  }
  return pairs;
})();

/** Piezas del arma equipada que colisionan con el cuerpo (vacío para armas cortantes). */
function weaponCaps(sk: Skeleton, outfit?: Outfit): Cap[] {
  const w = heldItem(outfit);
  if (!w || CUTTING.includes(w)) return [];
  return buildEquipment(sk, { items: [w], colors: {}, usePalette: false }).map((p, i) => ({
    id: `w${i}`, a: p.a, b: p.b, r0: p.r0, r1: p.r1,
  }));
}
/** Partes del cuerpo contra las que choca el arma (no las manos que la sujetan ni sus antebrazos). */
const WEAPON_HITS = ["spine", "chest", "head", "neck", "bust0", "bust1", "upperArmL", "thighFullL", "thighFullR", "shinL", "shinR", "footL", "footR"];

export type CollisionInfo = { worst: number; pair: [string, string] | null };

/** Solape de cada par comprobado (en unidades del maniquí, ya descontada la tolerancia; ≤ 0 = sin atravesar). */
export function collisionPairs(sk: Skeleton, outfit?: Outfit): { pair: [string, string]; v: number }[] {
  const caps = bodyCaps(sk);
  const out: { pair: [string, string]; v: number }[] = [];
  for (const [p, q] of PAIRS) {
    if (!caps[p] || !caps[q]) continue;
    out.push({ pair: [p, q], v: Math.max(penetration(caps[p], caps[q]), penetration(caps[q], caps[p])) / sk.scale });
  }
  for (const w of weaponCaps(sk, outfit)) {
    for (const q of WEAPON_HITS) {
      if (!caps[q]) continue;
      out.push({ pair: [w.id, q], v: Math.max(penetration(w, caps[q]), penetration(caps[q], w)) / sk.scale });
    }
  }
  return out;
}

/** Peor solape del maniquí en una pose ya resuelta (normalizado a su escala). */
export function collisionOf(sk: Skeleton, outfit?: Outfit): CollisionInfo {
  let worst = -Infinity, pair: [string, string] | null = null;
  for (const c of collisionPairs(sk, outfit)) if (c.v > worst) { worst = c.v; pair = c.pair; }
  return { worst, pair };
}

/** Umbral (en unidades del maniquí) por encima del cual se considera que una parte atraviesa a otra. */
export const COLLISION_EPS = 0.002;

type Ctx = { preset: PresetId; body: BodySettings; resolution: number; camera?: Camera; outfit?: Outfit };

/** Solape de una pose (en unidades del maniquí; ≤ 0 = sin atravesar). */
export function poseCollision(pose: Pose, c: Ctx) {
  return collisionOf(solve(pose, c.preset, c.body, c.resolution, c.camera), c.outfit).worst;
}

const lerpAngle = (a: number, b: number, t: number) => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};
function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const mix = (x: Record<BoneId, number>, y: Record<BoneId, number>) => {
    const o = {} as Record<BoneId, number>;
    for (const k of Object.keys(y) as BoneId[]) o[k] = lerpAngle(x[k] ?? 0, y[k], t);
    return o;
  };
  return { ...b, angles: mix(a.angles, b.angles), swing: mix(a.swing, b.swing), twist: mix(a.twist, b.twist) };
}

/**
 * Paso de pose con hitbox: si `next` hace que una parte atraviese a otra (más de lo que ya lo hacía
 * `prev`), avanza solo hasta el contacto. Así un brazo se detiene contra el cuerpo en vez de cruzarlo.
 */
export function constrainStep(prev: Pose, next: Pose, c: Ctx): Pose {
  const before = Math.max(COLLISION_EPS, poseCollision(prev, c));
  if (poseCollision(next, c) <= before) return next;
  let lo = 0, hi = 1;
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2;
    if (poseCollision(lerpPose(prev, next, mid), c) <= before) lo = mid; else hi = mid;
  }
  return lo > 0 ? lerpPose(prev, next, lo) : prev;
}
