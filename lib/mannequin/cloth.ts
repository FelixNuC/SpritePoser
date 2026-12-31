// Tela: capa, gabardina, túnica, falda, camisas, chaquetas y pantalones como mallas de partículas (Verlet +
// restricciones de distancia). Cada prenda tiene una o varias piezas (cuerpo, mangas, perneras).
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

export const CLOTH_ITEMS: ItemId[] = [
  "capa", "gabardina", "tunica", "falda", "camiseta", "sudadera", "chaqueta", "traje",
  "vaqueros", "pantalon", "pantalon_corto", "peto", "baggy",
];
export const isCloth = (id: ItemId) => CLOTH_ITEMS.includes(id);

/**
 * Pieza de tela: malla de `rows` filas por `cols` columnas (que se cierra en tubo si `wrap`), a partir de la
 * partícula `start`. `sub`: zona para los contornos (0 tronco, 1-2 brazos, 3-4 piernas).
 */
export type ClothPatch = { start: number; cols: number; rows: number; wrap: boolean; outward: number; sub: number; colliders: number[] };

export type ClothRig = {
  patches: ClothPatch[];
  pinned: Uint8Array; // 1 = sujeta al cuerpo
  rest: Float64Array; // posiciones de reposo (n·3)
  cons: Int32Array; // pares (i, j)
  len: Float64Array; // longitud de reposo de cada par
  stiff: Float64Array;
  colliders: Collider[];
  U: number; // píxeles por unidad
  /** Altura (y del mundo, hacia abajo) del suelo: el punto más bajo del cuerpo. */
  floor: number;
};

type Collider = { a: Vec3; b: Vec3; r0: number; r1: number; lat?: Vec3; back?: Vec3; depth?: number; tag: string };

// ---------- Vectores ----------
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mulV = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const norm = (a: Vec3): Vec3 => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
const Y: Vec3 = { x: 0, y: 1, z: 0 }, X: Vec3 = { x: 1, y: 0, z: 0 }, Z: Vec3 = { x: 0, y: 0, z: 1 };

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

/** Fila de una pieza: posición de cada columna y si va sujeta al cuerpo. */
type Row = { at: (c: number) => Vec3; pin: boolean };
type PatchSpec = { cols: number; wrap: boolean; rows: Row[]; sub: number; center: Vec3; bend: number; colliders: string[] | "all" };

/** Malla de cada prenda (columnas alrededor del cuerpo: ángulo θ, 0 = costado der., 90 = espalda, -90 = delante). */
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
  const yoke = (th: number, w = 1) => {
    const p = ring("chest", 1, th, 1, 1.2, shoulderHalf * w + pad);
    return add(p, mulV(k.axis("chest"), k.B("upperArmL").r0 * 0.55 * Math.abs(Math.cos(th))));
  };
  /** Pliegue: desplazamiento hacia fuera que alterna por columnas (cada pliegue algo distinto). */
  const pleat = (c: number, period: number) => Math.sin((c / period) * Math.PI * 2 + Math.sin(c * 1.1) * 0.5) * (0.75 + 0.5 * Math.abs(Math.sin(c * 2.3 + 0.4)));

  const patches: PatchSpec[] = [];
  const angles = (n: number, from: number, span: number, closed: boolean) =>
    Array.from({ length: n }, (_, i) => (from + (span * i) / (closed ? n : n - 1)) * DEG);

  /**
   * Prenda que cuelga (capa, gabardina, túnica, falda): filas sujetas y, debajo, filas libres que caen con vuelo
   * (`flare`) y pliegues que se abren hacia el bajo.
   */
  const hanging = (thetas: number[], wrap: boolean, pinnedRows: ((th: number) => Vec3)[], freeRows: number, freeLen: number, flare: number, bend: number) => {
    const down = mulV(k.axis("spine"), -1);
    const hipC = pinnedRows.length === 1 ? k.at("chest", 1) : k.at("spine", 0.2);
    const last = pinnedRows[pinnedRows.length - 1];
    const rows: Row[] = pinnedRows.map((f) => ({ at: (c: number) => f(thetas[c]), pin: true }));
    for (let f = 1; f <= freeRows; f++) {
      const s = f / freeRows;
      rows.push({
        pin: false,
        at: (c) => {
          const base = last(thetas[c]);
          const out = norm(sub(base, add(hipC, mulV(down, dot(sub(base, hipC), down)))));
          const fold = pleat(c, 6) * freeLen * 0.055 * Math.min(1, s * 1.6);
          const hem = s === 1 ? freeLen * 0.025 * Math.sin(c * 1.3 + 0.8) : 0;
          return add(base, add(mulV(down, freeLen * s + hem), mulV(out, freeLen * flare * s * 0.5 + fold)));
        },
      });
    }
    patches.push({ cols: thetas.length, wrap, rows, sub: 0, center: k.at("chest", 1), bend, colliders: "all" });
  };

  /**
   * Cuerpo de camisas y chaquetas: sujeto por los hombros; el resto cae holgado sobre el pecho y la espalda
   * hasta el bajo, con algo de pliegue. Los brazos no lo empujan (pasan por las sisas).
   */
  const shirtBody = (hemT: number, ease: number) => {
    const th = angles(22, -90, 360, true);
    const stations: [BoneId, number][] = [["chest", 0.62], ["chest", 0.18], ["spine", 0.75], ["spine", (0.75 + hemT) / 2], ["spine", hemT]];
    const rows: Row[] = [{ at: (c) => yoke(th[c]), pin: true }];
    stations.forEach(([id, t], i) => {
      const s = (i + 1) / stations.length;
      rows.push({
        pin: false,
        at: (c) => {
          const e = ease + pleat(c, 5.5) * 0.06 * s;
          return ring(id, t, th[c], e, e);
        },
      });
    });
    patches.push({ cols: th.length, wrap: true, rows, sub: 0, center: k.at("chest", 0.5), bend: 0.2, colliders: ["spine", "chest", "neck", "bust", "glutes", "belly", "thighL", "thighR"] });
  };

  /**
   * Tubo de tela a lo largo de una cadena de huesos (mangas, perneras). stations: hueso, posición, holgura y si
   * va sujeto. Las partes libres cuelgan alrededor del brazo o la pierna y se arrugan.
   */
  const tube = (stations: [BoneId, number, number, boolean][], sub: number, colliders: string[], cols = 10) => {
    const th = angles(cols, -90, 360, true);
    const rows: Row[] = stations.map(([id, t, m, pin], i) => ({
      pin,
      at: (c) => {
        const e = pin ? m : m + pleat(c, 3.3) * 0.08 * Math.min(1, i / 2);
        const r = k.rAt(id, t), d = k.depthOf(id);
        return add(k.at(id, t), add(mulV(k.lat(id), Math.cos(th[c]) * (r * e + pad)), mulV(k.back(id), Math.sin(th[c]) * (r * d * e + pad))));
      },
    }));
    patches.push({ cols, wrap: true, rows, sub, center: k.at(stations[0][0], stations[0][1]), bend: 0.18, colliders });
  };
  const sleeves = (long: boolean, ease: number) => {
    for (const s of ["L", "R"] as const) {
      const ua = `upperArm${s}` as BoneId, fa = `forearm${s}` as BoneId;
      const st: [BoneId, number, number, boolean][] = long
        ? [[ua, 0, ease, true], [ua, 0.35, ease, false], [ua, 0.7, ease, false], [ua, 1, ease, false], [fa, 0.3, ease, false], [fa, 0.62, ease, false], [fa, 0.9, ease * 0.9, true]]
        : [[ua, 0, ease, true], [ua, 0.22, ease * 1.05, false], [ua, 0.45, ease * 1.1, false]];
      tube(st, s === "L" ? 1 : 2, [ua, fa, `hand${s}`]);
    }
  };
  /** Cintura del pantalón: tela ajustada y sujeta (sin los extremos redondeados de una cápsula). */
  const waist = (m: number) => {
    const th = angles(18, -90, 360, true);
    const rows: Row[] = ([[0.26, 1, 1], [0.12, 1.04, 1.16], [-0.02, 1.08, 1.3]] as const).map(([t, ml, mb]) => ({
      pin: true, at: (c: number) => ring("spine", t, th[c], m * ml, m * mb),
    }));
    patches.push({ cols: th.length, wrap: true, rows, sub: 0, center: k.at("spine", 0.1), bend: 0.2, colliders: [] });
  };
  const legs = (kind: "largo" | "corto" | "ancho") => {
    waist(kind === "ancho" ? 1.22 : 1.1);
    for (const s of ["L", "R"] as const) {
      const th = `thigh${s}` as BoneId, sh = `shin${s}` as BoneId;
      const st: [BoneId, number, number, boolean][] = kind === "corto"
        ? [[th, 0.02, 1.2, true], [th, 0.3, 1.32, false], [th, 0.58, 1.42, false]]
        : kind === "ancho"
          ? [[th, 0.02, 1.4, true], [th, 0.4, 1.7, false], [th, 0.8, 1.85, false], [sh, 0.1, 1.95, false], [sh, 0.45, 1.85, false], [sh, 0.72, 1.6, false], [sh, 0.9, 1.25, true]]
          : [[th, 0.02, 1.16, true], [th, 0.36, 1.2, false], [th, 0.7, 1.24, false], [th, 1, 1.28, false], [sh, 0.33, 1.32, false], [sh, 0.66, 1.36, false], [sh, 0.97, 1.42, false]];
      tube(st, s === "L" ? 3 : 4, [th, sh, `foot${s}`], 10);
    }
  };

  switch (item) {
    case "gabardina": {
      const gap = 16; // abertura delantera (grados a cada lado)
      hanging(angles(27, -90 + gap, 360 - 2 * gap, false), false, [
        yoke,
        (th) => ring("chest", 0.62, th),
        (th) => ring("chest", 0.18, th),
        (th) => ring("spine", 0.6, th),
        (th) => ring("spine", 0.2, th, 1.18, 1.3),
      ], 6, k.boneLen("thighL") * 1.15, 0.25, 0.2);
      sleeves(true, 1.4);
      break;
    }
    case "tunica":
      hanging(angles(28, -90, 360, true), true, [
        yoke,
        (th) => ring("chest", 0.62, th),
        (th) => ring("chest", 0.18, th),
        (th) => ring("spine", 0.6, th),
        (th) => ring("spine", 0.2, th, 1.18, 1.3),
      ], 3, k.boneLen("thighL") * 0.6, 0.3, 0.2);
      sleeves(false, 1.45);
      break;
    case "falda":
      // Sujeta a la cintura y la cadera; el vuelo cae libre hasta la rodilla.
      hanging(angles(32, -90, 360, true), true, [(th) => ring("spine", 0.32, th, 1.16, 1.2), (th) => ring("spine", 0.1, th, 1.24, 1.36)],
        4, k.boneLen("thighL") * 0.78, 0.7, 0.32);
      break;
    case "capa":
      // Cubre la espalda y los hombros; solo la línea de hombros va sujeta.
      hanging(angles(25, -25, 230, false), false, [(th) => yoke(th)], 10,
        k.boneLen("chest") + k.boneLen("spine") + k.boneLen("thighL") + k.boneLen("shinL") * 0.55, 0.35, 0.13);
      break;
    case "camiseta": shirtBody(0.28, 1.2); sleeves(false, 1.45); break;
    case "sudadera": shirtBody(0.1, 1.3); sleeves(true, 1.5); break;
    case "chaqueta": shirtBody(0.18, 1.24); sleeves(true, 1.38); break;
    case "traje": shirtBody(0.1, 1.18); sleeves(true, 1.32); break;
    case "vaqueros": case "pantalon": case "peto": legs("largo"); break;
    case "pantalon_corto": legs("corto"); break;
    case "baggy": legs("ancho"); break;
    default:
      return null;
  }

  // Colisiones con el cuerpo (secciones elípticas en el torso).
  const colliders: Collider[] = [];
  const cap = (id: BoneId, m = 1) => {
    const d = k.depthOf(id);
    colliders.push({ tag: id, a: k.B(id).start, b: k.B(id).end, r0: k.B(id).r0 * m, r1: k.B(id).r1 * m, ...(d !== 1 ? { lat: k.lat(id), back: k.back(id), depth: d } : {}) });
  };
  for (const id of ["spine", "chest", "neck", "head", "upperArmL", "upperArmR", "forearmL", "forearmR", "handL", "handR", "thighL", "thighR", "shinL", "shinR", "footL", "footR"] as BoneId[]) cap(id, id.startsWith("thigh") ? 1.08 : 1);
  for (const v of sk.glutes) colliders.push({ tag: "glutes", a: v.center, b: v.center, r0: v.r, r1: v.r });
  for (const v of sk.bust) colliders.push({ tag: "bust", a: v.center, b: v.center, r0: v.r, r1: v.r });
  for (const v of sk.extras) if (v.part !== "armL" && v.part !== "armR") colliders.push({ tag: "belly", a: v.center, b: v.end ?? v.center, r0: v.r, r1: v.r });

  // Partículas y restricciones (estructura, cizalla y flexión saltando uno) de cada pieza.
  const total = patches.reduce((n, p) => n + p.cols * p.rows.length, 0);
  const rest = new Float64Array(total * 3), pinned = new Uint8Array(total);
  const get = (i: number): Vec3 => ({ x: rest[i * 3], y: rest[i * 3 + 1], z: rest[i * 3 + 2] });
  const pairs: number[] = [], stiff: number[] = [];
  const out: ClothPatch[] = [];
  let start = 0;
  for (const p of patches) {
    const { cols, wrap } = p, rows = p.rows.length;
    p.rows.forEach((row, r) => {
      for (let c = 0; c < cols; c++) {
        const i = start + r * cols + c, v = row.at(c);
        rest[i * 3] = v.x; rest[i * 3 + 1] = v.y; rest[i * 3 + 2] = v.z;
        pinned[i] = row.pin ? 1 : 0;
      }
    });
    const idx = (r: number, c: number) => start + r * cols + ((c + cols) % cols);
    const addPair = (a: number, b: number, s: number) => { pairs.push(a, b); stiff.push(s); };
    const cMax = wrap ? cols : cols - 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cMax; c++) addPair(idx(r, c), idx(r, c + 1), 1);
      if (wrap || cols > 2) for (let c = 0; c < (wrap ? cols : cols - 2); c++) addPair(idx(r, c), idx(r, c + 2), p.bend);
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols; c++) addPair(idx(r, c), idx(r + 1, c), 1);
      for (let c = 0; c < cMax; c++) { addPair(idx(r, c), idx(r + 1, c + 1), 0.6); addPair(idx(r, c + 1), idx(r + 1, c), 0.6); }
    }
    for (let r = 0; r < rows - 2; r++) for (let c = 0; c < cols; c++) addPair(idx(r, c), idx(r + 2, c), p.bend * 1.2);
    // Sentido "hacia fuera" de la malla (para distinguir el forro).
    const e1 = sub(get(idx(0, 1)), get(idx(0, 0))), e2 = sub(get(idx(1, 0)), get(idx(0, 0)));
    const nrm = { x: e1.y * e2.z - e1.z * e2.y, y: e1.z * e2.x - e1.x * e2.z, z: e1.x * e2.y - e1.y * e2.x };
    const outward = dot(nrm, sub(get(idx(0, 0)), p.center)) >= 0 ? 1 : -1;
    const cl = p.colliders === "all" ? colliders.map((_, i) => i) : colliders.flatMap((c, i) => ((p.colliders as string[]).includes(c.tag) ? [i] : []));
    out.push({ start, cols, rows, wrap, outward, sub: p.sub, colliders: cl });
    start += cols * rows;
  }
  const cons = new Int32Array(pairs);
  const L = new Float64Array(cons.length / 2);
  for (let i = 0; i < L.length; i++) L[i] = len(sub(get(cons[i * 2]), get(cons[i * 2 + 1])));

  // Suelo: el punto más bajo del cuerpo (normalmente la planta de los pies).
  let floor = -Infinity;
  for (const b of Object.values(sk.bones)) floor = Math.max(floor, b.start.y + b.r0, b.end.y + b.r1);

  return { patches: out, pinned, rest, cons, len: L, stiff: new Float64Array(stiff), colliders, U, floor };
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
  for (const pt of rig.patches) for (const ci of pt.colliders) {
    const c = rig.colliders[ci];
    const ab = sub(c.b, c.a), l2 = dot(ab, ab);
    const rMax = Math.max(c.r0, c.r1) + margin;
    for (let i = pt.start; i < pt.start + pt.cols * pt.rows; i++) {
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
    return cached(rig, saved, () => drape(rig, P, 30, 10));
  }
  return cached(rig, undefined, () => drape(rig));
}

// La caída es lo más caro de dibujar: se guarda el resultado para no repetirla si el cuerpo no se ha movido
// (al girar la cámara, cambiar el estilo o la luz, o al redibujar sin cambios).
const CACHE: { key: number; saved?: Float32Array; P: Float64Array }[] = [];
function cached(rig: ClothRig, saved: Float32Array | undefined, make: () => Float64Array) {
  let h = rig.rest.length;
  for (let i = 0; i < rig.rest.length; i++) h = (h * 31 + Math.round(rig.rest[i] * 1000) * (i + 1)) % 2147483647;
  const hit = CACHE.find((c) => c.key === h && c.saved === saved);
  if (hit) return Float64Array.from(hit.P);
  const P = make();
  CACHE.unshift({ key: h, saved, P: Float64Array.from(P) });
  if (CACHE.length > 24) CACHE.pop();
  return P;
}
