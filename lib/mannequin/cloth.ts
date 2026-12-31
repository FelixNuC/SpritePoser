// Tela: capa, gabardina, túnica y falda como mallas de partículas (Verlet + restricciones de distancia).
// La parte alta va sujeta al cuerpo (sigue la pose); la baja cuelga por gravedad y choca con el cuerpo.
// Todo se calcula en el mundo (sin cámara), en píxeles del sprite.
//
// - La gravedad siempre actúa en el mundo: la tela cae hacia el suelo (a los pies del maniquí) sea cual sea
//   la pose, y se apoya en un suelo a la altura del punto más bajo del cuerpo.
// - Sin estado guardado, la tela se deja caer (drape) desde su forma inicial cada vez que cambia la pose.
// - Con el botón derecho se simula con inercia (simStep); al soltar se queda tal cual (congelada) y se guarda
//   en coordenadas locales del personaje (toLocal). Si luego cambia la postura, esa forma vuelve a caer.

import { BONE_BY_ID, apply, orientMatrix, type BoneId, type Pose, type Skeleton, type Vec3 } from "./model";
import type { ItemId } from "./equipment";

export const CLOTH_ITEMS: ItemId[] = ["capa", "gabardina", "tunica", "falda"];
export const isCloth = (id: ItemId) => CLOTH_ITEMS.includes(id);

export type ClothRig = {
  cols: number; rows: number; wrap: boolean;
  pinned: Uint8Array; // 1 = sujeta al cuerpo
  rest: Float64Array; // posiciones de reposo (n·3)
  cons: Int32Array; // pares (i, j)
  len: Float64Array; // longitud de reposo de cada par
  stiff: Float64Array;
  colliders: Collider[];
  U: number; // píxeles por unidad
  /** Altura (y del mundo, hacia abajo) del suelo: el punto más bajo del cuerpo. */
  floor: number;
  /** Lado de fuera de la tela: +1 o -1 según el sentido de la malla. */
  outward: number;
};

type Collider = { a: Vec3; b: Vec3; r0: number; r1: number; lat?: Vec3; back?: Vec3; depth?: number };

// ---------- Vectores ----------
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mulV = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const norm = (a: Vec3): Vec3 => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
const Y: Vec3 = { x: 0, y: 1, z: 0 }, Z: Vec3 = { x: 0, y: 0, z: 1 }, X: Vec3 = { x: 1, y: 0, z: 0 };

function kit(sk: Skeleton) {
  const B = (id: BoneId) => sk.bones[id];
  const boneLen = (id: BoneId) => len(sub(B(id).end, B(id).start));
  const axis = (id: BoneId) => (boneLen(id) > 1e-6 ? norm(sub(B(id).end, B(id).start)) : apply(B(id).frame, X));
  const lat = (id: BoneId) => apply(B(id).frame, Y);
  const back = (id: BoneId) => apply(B(id).frame, Z);
  const rAt = (id: BoneId, t: number) => B(id).r0 + (B(id).r1 - B(id).r0) * t;
  const depthOf = (id: BoneId) => BONE_BY_ID[id].depth ?? 1;
  const at = (id: BoneId, t: number) => add(B(id).start, mulV(axis(id), boneLen(id) * t));
  return { B, boneLen, axis, lat, back, rAt, depthOf, at };
}

/** Malla de cada prenda: columnas alrededor del cuerpo (ángulo θ: 0 = costado der., 90 = espalda, -90 = delante). */
export function rigFor(item: ItemId, sk: Skeleton): ClothRig | null {
  const k = kit(sk);
  const U = sk.scale, pad = U * 0.014;
  const shoulderHalf = len(sub(k.B("clavL").end, k.B("clavL").start)) + k.B("upperArmL").r0 * 0.75;
  const DEG = Math.PI / 180;

  /** Anillo elíptico alrededor de un hueso. */
  const ring = (id: BoneId, t: number, th: number, mLat = 1.14, mBack = 1.14, latAbs?: number) => {
    const r = k.rAt(id, t), d = k.depthOf(id);
    const rl = latAbs ?? r * mLat + pad;
    const rb = r * d * mBack + pad;
    return add(k.at(id, t), add(mulV(k.lat(id), Math.cos(th) * rl), mulV(k.back(id), Math.sin(th) * rb)));
  };
  /** Canesú: línea de hombros (más ancha que el pecho y algo levantada en los costados). */
  const yoke = (th: number) => {
    const p = ring("chest", 1, th, 1, 1.2, shoulderHalf + pad);
    return add(p, mulV(k.axis("chest"), k.B("upperArmL").r0 * 0.55 * Math.abs(Math.cos(th))));
  };

  let thetas: number[], wrap = false;
  let pinnedRows: ((th: number) => Vec3)[];
  let freeRows: number, freeLen: number, flare: number;
  /** Rigidez a la flexión: baja = cae y se pliega como tela fina; alta = mantiene el vuelo (falda). */
  let bend = 0.2;

  switch (item) {
    case "gabardina": {
      const gap = 16; // abertura delantera (grados a cada lado)
      thetas = Array.from({ length: 27 }, (_, i) => (-90 + gap + ((360 - 2 * gap) * i) / 26) * DEG);
      pinnedRows = [
        yoke,
        (th) => ring("chest", 0.62, th),
        (th) => ring("chest", 0.18, th),
        (th) => ring("spine", 0.6, th),
        (th) => ring("spine", 0.2, th, 1.18, 1.3),
      ];
      freeRows = 6; freeLen = k.boneLen("thighL") * 1.15; flare = 0.25;
      break;
    }
    case "tunica": {
      wrap = true;
      thetas = Array.from({ length: 28 }, (_, i) => (-90 + (360 * i) / 28) * DEG);
      pinnedRows = [
        yoke,
        (th) => ring("chest", 0.62, th),
        (th) => ring("chest", 0.18, th),
        (th) => ring("spine", 0.6, th),
        (th) => ring("spine", 0.2, th, 1.18, 1.3),
      ];
      freeRows = 3; freeLen = k.boneLen("thighL") * 0.6; flare = 0.3;
      break;
    }
    case "falda": {
      // Sujeta a la cintura y la cadera; el vuelo cae libre hasta la rodilla.
      wrap = true;
      thetas = Array.from({ length: 32 }, (_, i) => (-90 + (360 * i) / 32) * DEG);
      pinnedRows = [(th) => ring("spine", 0.32, th, 1.16, 1.2), (th) => ring("spine", 0.1, th, 1.24, 1.36)];
      freeRows = 4; freeLen = k.boneLen("thighL") * 0.78; flare = 0.7; bend = 0.32;
      break;
    }
    case "capa": {
      // Cubre la espalda y los hombros; solo la línea de hombros va sujeta.
      thetas = Array.from({ length: 25 }, (_, i) => (-25 + (230 * i) / 24) * DEG);
      pinnedRows = [(th) => yoke(th)];
      freeRows = 10;
      freeLen = k.boneLen("chest") + k.boneLen("spine") + k.boneLen("thighL") + k.boneLen("shinL") * 0.55;
      flare = 0.35; bend = 0.13;
      break;
    }
    default:
      return null;
  }

  const cols = thetas.length, rows = pinnedRows.length + freeRows, n = cols * rows;
  const rest = new Float64Array(n * 3), pinned = new Uint8Array(n);
  const set = (i: number, p: Vec3) => { rest[i * 3] = p.x; rest[i * 3 + 1] = p.y; rest[i * 3 + 2] = p.z; };
  const get = (i: number): Vec3 => ({ x: rest[i * 3], y: rest[i * 3 + 1], z: rest[i * 3 + 2] });
  const down = mulV(k.axis("spine"), -1);
  const lastPinned = pinnedRows.length - 1;
  const hipC = lastPinned === 0 ? k.at("chest", 1) : k.at("spine", 0.2);
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < pinnedRows.length; r++) { set(r * cols + c, pinnedRows[r](thetas[c])); pinned[r * cols + c] = 1; }
    const base = get(lastPinned * cols + c);
    const out = norm(sub(base, add(hipC, mulV(down, dot(sub(base, hipC), down)))));
    // Pliegues: la tela que cuelga tiene más vuelo que donde va sujeta, y ese sobrante forma ondas verticales
    // que se abren hacia el bajo (cada una algo distinta, para que no parezca un acordeón).
    const ph = (c / 6) * Math.PI * 2 + Math.sin(c * 1.1) * 0.5;
    const depth = 0.75 + 0.5 * Math.abs(Math.sin(c * 2.3 + 0.4));
    for (let f = 1; f <= freeRows; f++) {
      const s = f / freeRows;
      const fold = Math.sin(ph) * freeLen * 0.055 * depth * Math.min(1, s * 1.6);
      // El bajo no es recto: unas columnas cuelgan algo más que otras.
      const hem = s === 1 ? freeLen * 0.025 * Math.sin(c * 1.3 + 0.8) : 0;
      set((lastPinned + f) * cols + c, add(base, add(mulV(down, freeLen * s + hem), mulV(out, freeLen * flare * s * 0.5 + fold))));
    }
  }

  // Restricciones: estructura, cizalla y flexión (saltando uno).
  const pairs: number[] = [], stiff: number[] = [];
  const idx = (r: number, c: number) => r * cols + ((c + cols) % cols);
  const addPair = (a: number, b: number, s: number) => { pairs.push(a, b); stiff.push(s); };
  const cMax = wrap ? cols : cols - 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cMax; c++) addPair(idx(r, c), idx(r, c + 1), 1);
    if (wrap || cols > 2) for (let c = 0; c < (wrap ? cols : cols - 2); c++) addPair(idx(r, c), idx(r, c + 2), bend);
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) addPair(idx(r, c), idx(r + 1, c), 1);
    for (let c = 0; c < cMax; c++) { addPair(idx(r, c), idx(r + 1, c + 1), 0.6); addPair(idx(r, c + 1), idx(r + 1, c), 0.6); }
  }
  for (let r = 0; r < rows - 2; r++) for (let c = 0; c < cols; c++) addPair(idx(r, c), idx(r + 2, c), bend * 1.2);
  const cons = new Int32Array(pairs);
  const L = new Float64Array(cons.length / 2);
  for (let i = 0; i < L.length; i++) L[i] = len(sub(get(cons[i * 2]), get(cons[i * 2 + 1])));

  // Colisiones con el cuerpo (secciones elípticas en el torso).
  const colliders: Collider[] = [];
  const cap = (id: BoneId, m = 1) => {
    const d = k.depthOf(id);
    colliders.push({ a: k.B(id).start, b: k.B(id).end, r0: k.B(id).r0 * m, r1: k.B(id).r1 * m, ...(d !== 1 ? { lat: k.lat(id), back: k.back(id), depth: d } : {}) });
  };
  for (const id of ["spine", "chest", "neck", "head", "upperArmL", "upperArmR", "forearmL", "forearmR", "thighL", "thighR", "shinL", "shinR", "footL", "footR"] as BoneId[]) cap(id, id.startsWith("thigh") ? 1.08 : 1);
  for (const v of [...sk.glutes, ...sk.bust]) colliders.push({ a: v.center, b: v.center, r0: v.r, r1: v.r });

  // Sentido "hacia fuera" de la malla (para distinguir el forro).
  const i0 = 0, i1 = 1, i2 = cols;
  const e1 = sub(get(i1), get(i0)), e2 = sub(get(i2), get(i0));
  const nrm = { x: e1.y * e2.z - e1.z * e2.y, y: e1.z * e2.x - e1.x * e2.z, z: e1.x * e2.y - e1.y * e2.x };
  const radial = sub(get(i0), k.at("chest", 1));
  const outward = dot(nrm, radial) >= 0 ? 1 : -1;

  // Suelo: el punto más bajo del cuerpo (normalmente la planta de los pies).
  let floor = -Infinity;
  for (const b of Object.values(sk.bones)) floor = Math.max(floor, b.start.y + b.r0, b.end.y + b.r1);

  return { cols, rows, wrap, pinned, rest, cons, len: L, stiff: new Float64Array(stiff), colliders, U, floor, outward };
}

// ---------- Solver ----------
function satisfy(rig: ClothRig, P: Float64Array, iters: number) {
  const { cons, len: L, stiff, pinned } = rig;
  for (let it = 0; it < iters; it++) {
    for (let c = 0; c < L.length; c++) {
      const a = cons[c * 2], b = cons[c * 2 + 1];
      const wa = pinned[a] ? 0 : 1, wb = pinned[b] ? 0 : 1;
      if (!(wa + wb)) continue;
      const dx = P[b * 3] - P[a * 3], dy = P[b * 3 + 1] - P[a * 3 + 1], dz = P[b * 3 + 2] - P[a * 3 + 2];
      const d = Math.hypot(dx, dy, dz) || 1e-9;
      // La tela casi no se estira, pero sí se arruga (comprime) con facilidad.
      let diff = (d - L[c]) / d;
      if (diff < 0) diff *= 0.5;
      diff *= stiff[c] / (wa + wb);
      P[a * 3] += dx * diff * wa; P[a * 3 + 1] += dy * diff * wa; P[a * 3 + 2] += dz * diff * wa;
      P[b * 3] -= dx * diff * wb; P[b * 3 + 1] -= dy * diff * wb; P[b * 3 + 2] -= dz * diff * wb;
    }
    collide(rig, P);
  }
}

function collide(rig: ClothRig, P: Float64Array) {
  const margin = rig.U * 0.016;
  const n = rig.pinned.length;
  // Suelo
  const fy = rig.floor - rig.U * 0.006;
  for (let i = 0; i < n; i++) if (!rig.pinned[i] && P[i * 3 + 1] > fy) P[i * 3 + 1] = fy;
  for (const c of rig.colliders) {
    const ab = sub(c.b, c.a), l2 = dot(ab, ab);
    const rMax = Math.max(c.r0, c.r1) + margin;
    for (let i = 0; i < n; i++) {
      if (rig.pinned[i]) continue;
      const p = { x: P[i * 3], y: P[i * 3 + 1], z: P[i * 3 + 2] };
      const t = l2 > 1e-9 ? Math.max(0, Math.min(1, dot(sub(p, c.a), ab) / l2)) : 0;
      const q = add(c.a, mulV(ab, t));
      const v = sub(p, q);
      if (Math.abs(v.x) > rMax || Math.abs(v.y) > rMax || Math.abs(v.z) > rMax) continue;
      const R = c.r0 + (c.r1 - c.r0) * t + margin;
      if (c.lat && c.back && c.depth) {
        const l = dot(v, c.lat), f = dot(v, c.back);
        const ax = sub(v, add(mulV(c.lat, l), mulV(c.back, f)));
        const e = Math.hypot(l, f / c.depth);
        const axLen = len(ax);
        if (e < R && axLen < R * 0.5) {
          const s = e > 1e-6 ? R / e : 1;
          const np = add(q, add(ax, add(mulV(c.lat, l * s), mulV(c.back, (e > 1e-6 ? f : -R * c.depth) * s))));
          P[i * 3] = np.x; P[i * 3 + 1] = np.y; P[i * 3 + 2] = np.z;
        }
      } else {
        const d = len(v);
        if (d < R) {
          const dir = d > 1e-6 ? mulV(v, 1 / d) : Y;
          const np = add(q, mulV(dir, R));
          P[i * 3] = np.x; P[i * 3 + 1] = np.y; P[i * 3 + 2] = np.z;
        }
      }
    }
  }
}

const GRAVITY: Vec3 = { x: 0, y: 1, z: 0 }; // en el mundo, y hacia abajo

/**
 * Caída por gravedad hasta el reposo, con algo de inercia para que la tela "caiga" de verdad
 * (si el maniquí está tumbado o inclinado, cuelga hacia el suelo en vez de seguir al cuerpo).
 */
export function drape(rig: ClothRig, start?: Float64Array, steps = 60, iters = 3): Float64Array {
  const P = start ? Float64Array.from(start) : Float64Array.from(rig.rest);
  pin(rig, P);
  const prev = Float64Array.from(P);
  const g = rig.U * 0.0035;
  for (let it = 0; it < steps; it++) {
    // Al final, sin inercia: se asienta sin oscilar.
    const keep = it < steps - 12 ? 0.88 : 0;
    verlet(rig, P, prev, keep, g);
    pin(rig, P);
    satisfy(rig, P, iters);
  }
  return P;
}

/** Integración de Verlet con gravedad y rozamiento con el suelo. */
function verlet(rig: ClothRig, P: Float64Array, prev: Float64Array, keep: number, g: number, vMax = Infinity) {
  const fy = rig.floor - rig.U * 0.006;
  for (let i = 0; i < rig.pinned.length; i++) {
    if (rig.pinned[i]) continue;
    let vx = (P[i * 3] - prev[i * 3]) * keep, vy = (P[i * 3 + 1] - prev[i * 3 + 1]) * keep, vz = (P[i * 3 + 2] - prev[i * 3 + 2]) * keep;
    // En el suelo la tela no resbala.
    if (P[i * 3 + 1] >= fy - 1e-6) { vx *= 0.3; vz *= 0.3; }
    const v = Math.hypot(vx, vy, vz);
    if (v > vMax) { vx *= vMax / v; vy *= vMax / v; vz *= vMax / v; }
    prev[i * 3] = P[i * 3]; prev[i * 3 + 1] = P[i * 3 + 1]; prev[i * 3 + 2] = P[i * 3 + 2];
    P[i * 3] += vx + GRAVITY.x * g; P[i * 3 + 1] += vy + GRAVITY.y * g; P[i * 3 + 2] += vz + GRAVITY.z * g;
  }
}

function pin(rig: ClothRig, P: Float64Array) {
  for (let i = 0; i < rig.pinned.length; i++) if (rig.pinned[i]) { P[i * 3] = rig.rest[i * 3]; P[i * 3 + 1] = rig.rest[i * 3 + 1]; P[i * 3 + 2] = rig.rest[i * 3 + 2]; }
}

/** Un paso de simulación con inercia (Verlet). P y prev se actualizan. */
export function simStep(rig: ClothRig, P: Float64Array, prev: Float64Array, dt: number) {
  const g = rig.U * 9 * dt * dt; // gravedad (alturas de maniquí / s²), algo exagerada para que la tela pese
  // Rozamiento con el aire: la tela pierde velocidad rápido y no sale volando.
  verlet(rig, P, prev, Math.pow(0.04, dt), g, rig.U * 2.2 * dt);
  pin(rig, P);
  for (let i = 0; i < rig.pinned.length; i++) if (rig.pinned[i]) for (let a = 0; a < 3; a++) prev[i * 3 + a] = P[i * 3 + a];
  satisfy(rig, P, 10);
}

// ---------- Coordenadas locales del personaje ----------
/** Mundo (px) → local del personaje (unidades), para guardar la forma. */
export function toLocal(pose: Pose, U: number, P: Float64Array): Float32Array {
  const m = orientMatrix(pose), out = new Float32Array(P.length);
  const ox = pose.x, oy = pose.y, oz = pose.z ?? 0;
  for (let i = 0; i < P.length; i += 3) {
    const v = { x: (P[i] - ox) / U, y: (P[i + 1] - oy) / U, z: (P[i + 2] - oz) / U };
    // transpuesta = inversa
    out[i] = m[0] * v.x + m[3] * v.y + m[6] * v.z;
    out[i + 1] = m[1] * v.x + m[4] * v.y + m[7] * v.z;
    out[i + 2] = m[2] * v.x + m[5] * v.y + m[8] * v.z;
  }
  return out;
}
export function fromLocal(pose: Pose, U: number, L: Float32Array): Float64Array {
  const m = orientMatrix(pose), out = new Float64Array(L.length);
  const ox = pose.x, oy = pose.y, oz = pose.z ?? 0;
  for (let i = 0; i < L.length; i += 3) {
    const p = apply(m, { x: L[i] * U, y: L[i + 1] * U, z: L[i + 2] * U });
    out[i] = p.x + ox; out[i + 1] = p.y + oy; out[i + 2] = p.z + oz;
  }
  return out;
}

/** Mayor desplazamiento de una partícula en el último paso (para saber si la tela ya se ha asentado). */
export function motion(P: Float64Array, prev: Float64Array) {
  let m = 0;
  for (let i = 0; i < P.length; i += 3) m = Math.max(m, Math.hypot(P[i] - prev[i], P[i + 1] - prev[i + 1], P[i + 2] - prev[i + 2]));
  return m;
}

/** ¿Misma postura (ángulos, inclinación y giro en el plano)? La posición y el giro sobre la vertical no importan: la tela se guarda en coordenadas locales. */
export function samePosture(a: Pose, b: Pose) {
  const eq = (x: Record<string, number>, y: Record<string, number>) => Object.keys(x).every((k) => Math.abs(x[k] - (y[k] ?? 0)) < 1e-6);
  // El giro (yaw) es alrededor de la vertical: no cambia hacia dónde cae la tela respecto al cuerpo.
  return Math.abs(a.pitch - b.pitch) < 1e-6 && Math.abs(a.rotation - b.rotation) < 1e-6
    && eq(a.angles, b.angles) && eq(a.swing, b.swing) && eq(a.twist ?? {}, b.twist ?? {});
}

/**
 * Posición de la tela para dibujar.
 * - Con forma guardada y la misma postura con la que se guardó (o mientras se simula): tal cual, sin saltos.
 * - Con forma guardada pero otra postura: vuelve a caer con la gravedad desde esa forma, conservando pliegues
 *   (con la misma rigidez que la simulación, para que no se estire).
 * - Sin forma guardada: caída desde la forma inicial.
 */
export function clothPositions(rig: ClothRig, pose: Pose, saved?: Float32Array, live = false, savedPose?: Pose): Float64Array {
  if (saved && saved.length === rig.rest.length) {
    const P = fromLocal(pose, rig.U, saved);
    if (live || (savedPose && samePosture(pose, savedPose))) { pin(rig, P); satisfy(rig, P, 2); return P; }
    return drape(rig, P, 30, 10);
  }
  return drape(rig);
}
