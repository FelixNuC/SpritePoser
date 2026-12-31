// Criaturas articuladas: cuadrúpedos (perro, gato, caballo), pájaro, dragón, serpiente, araña, pez, tiburón y un
// brazo robótico. Todas comparten el mismo sistema: un esqueleto de huesos definido como datos, cinemática
// directa, IK por cadenas (al arrastrar la punta de una pata, la pata entera la sigue), límites y poses.
//
// Convención (vista de perfil, con la criatura mirando a la derecha): en el marco de cada hueso, x va a lo largo
// del hueso, y hacia abajo (en el plano de perfil) y z de lado (-z: el lado derecho de la criatura, el que mira
// a la cámara). Giros locales de cada hueso: a = doblar en el plano de perfil (rotZ), s = abrir hacia los lados
// (rotY) y t = torsión (rotX).

import {
  apply, defaultCamera, mul, normAngle, orientMatrix, projectPoint, rotX, rotY, rotZ,
  type Camera, type Mat3, type Pose, type Vec3,
} from "./model";
import type { MaterialId } from "./render";

export type CreatureId = "perro" | "gato" | "caballo" | "pajaro" | "dragon" | "serpiente" | "arana" | "pez" | "tiburon" | "brazo";
type Lim = [number, number];
type Axis = "a" | "s" | "t";

export type CBone = {
  id: string; label: string; parent: string | null;
  /** Origen en el marco del padre, desde su inicio (unidades). Sin él, al final del padre. */
  offset?: [number, number, number];
  len: number; r0: number; r1: number;
  /** Giros de reposo (grados, locales): a, s, t. */
  rest: [number, number, number];
  /** Límites locales absolutos (grados). Un eje sin límite gira libre; [v, v] lo bloquea. */
  lim?: Partial<Record<Axis, Lim>>;
  /** Índice de color (0 cuerpo, 1 detalles, 2 ojos…) o un color fijo. */
  color?: number | string;
  group: number;
  hidden?: boolean;
  /** Sección aplanada: radio r en un eje y r·depth en `axis` (y = arriba/abajo, z = de lado). */
  flat?: { depth: number; axis: "y" | "z" };
  mat?: MaterialId;
  /** Se arrastra por su final. chain: cuántos huesos (hacia la raíz) se mueven al arrastrarlo (IK). */
  handle?: { chain?: number; axes?: Axis[]; joy?: { h: Axis; v?: Axis } };
  /** Extremidad (para atenuar la del lado lejano). */
  limb?: boolean;
};

export type CreaturePose = { a: Record<string, number>; s: Record<string, number>; t: Record<string, number> };
export type CreatureSettings = { size: number; colors: string[] };
type PoseSpec = Record<string, { a?: number; s?: number; t?: number }>;
export type CreaturePoseDef = { id: string; label: string; spec: PoseSpec };

export type SolvedCBone = { id: string; start: Vec3; end: Vec3; frame: Mat3; axisA: Vec3; axisS: Vec3; r0: number; r1: number };
export type CreatureSkeleton = { root: Vec3; rootFrame: Mat3; bones: Record<string, SolvedCBone>; scale: number };

export type CPrim = { a: Vec3; b: Vec3; r0: number; r1: number; color: string; group: number; mat?: MaterialId; far?: boolean; ell?: { lat: Vec3; fwd: Vec3; depth: number } };
export type CTri = { p: [Vec3, Vec3, Vec3]; n: [Vec3, Vec3, Vec3]; color: string; group: number; mat?: MaterialId };
type Geo = { prims: CPrim[]; tris: CTri[] };

export type CreatureDef = {
  id: CreatureId; label: string; cat: "animales" | "fantasia" | "maquinas";
  bones: CBone[];
  /** Píxeles por unidad, como fracción de la resolución. */
  unit: number;
  colors: string[]; colorLabels: string[];
  poses: CreaturePoseDef[];
  extras?: (k: ExtraKit) => void;
  /** Flota (peces): se coloca en el centro del marco y sus poses no se apoyan en el suelo. */
  floats?: boolean;
};

const DEG = Math.PI / 180;

// ---------- Vectores ----------
const V = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const add = (a: Vec3, b: Vec3) => V(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a: Vec3, b: Vec3) => V(a.x - b.x, a.y - b.y, a.z - b.z);
const mulV = (a: Vec3, k: number) => V(a.x * k, a.y * k, a.z * k);
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const norm = (a: Vec3) => mulV(a, 1 / (len(a) || 1));
const cross = (a: Vec3, b: Vec3) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const lerp = (a: Vec3, b: Vec3, t: number) => V(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
const comb = (p: Vec3, ...terms: [Vec3, number][]) => terms.reduce((acc, [v, k]) => add(acc, mulV(v, k)), p);

// ---------- Pose ----------
export function restCreaturePose(def: CreatureDef): CreaturePose {
  const a: Record<string, number> = {}, s: Record<string, number> = {}, t: Record<string, number> = {};
  for (const b of def.bones) { a[b.id] = b.rest[0] * DEG; s[b.id] = b.rest[1] * DEG; t[b.id] = b.rest[2] * DEG; }
  return { a, s, t };
}
export const boneLimit = (b: CBone, ax: Axis): Lim => b.lim?.[ax] ?? [-180, 180];
export function clampCreature(def: CreatureDef, p: CreaturePose): CreaturePose {
  const out: CreaturePose = { a: { ...p.a }, s: { ...p.s }, t: { ...p.t } };
  for (const b of def.bones) for (const ax of ["a", "s", "t"] as Axis[]) {
    const [lo, hi] = boneLimit(b, ax);
    const v = normAngle(out[ax][b.id] ?? 0);
    out[ax][b.id] = lo <= -180 && hi >= 180 ? v : Math.max(lo * DEG, Math.min(hi * DEG, v));
  }
  return out;
}
export function creaturePreset(def: CreatureDef, id: string): CreaturePose {
  const p = restCreaturePose(def);
  const spec = def.poses.find((q) => q.id === id)?.spec ?? {};
  for (const [bid, v] of Object.entries(spec)) {
    if (v.a !== undefined) p.a[bid] = v.a * DEG;
    if (v.s !== undefined) p.s[bid] = v.s * DEG;
    if (v.t !== undefined) p.t[bid] = v.t * DEG;
  }
  return clampCreature(def, p);
}

// ---------- Cinemática ----------
export const creatureScale = (def: CreatureDef, resolution: number, s: CreatureSettings) => resolution * def.unit * s.size;

export function solveCreature(def: CreatureDef, place: Pose, cp: CreaturePose, s: CreatureSettings, resolution: number, cam: Camera = defaultCamera()): CreatureSkeleton {
  const scale = creatureScale(def, resolution, s);
  const root = projectPoint(cam, { x: place.x, y: place.y, z: place.z ?? 0 }, resolution);
  const rootFrame = mul(orientMatrix(cam), orientMatrix(place));
  const bones: Record<string, SolvedCBone> = {};
  for (const b of def.bones) {
    const parent = b.parent ? bones[b.parent] : null;
    const pFrame = parent ? parent.frame : rootFrame;
    const mid = mul(pFrame, rotZ(cp.a[b.id] ?? 0));
    const frame = mul(mid, mul(rotY(cp.s[b.id] ?? 0), rotX(cp.t[b.id] ?? 0)));
    let start: Vec3;
    const base = parent ? parent.start : root;
    if (b.offset || !parent) {
      const o = apply(pFrame, V(...(b.offset ?? [0, 0, 0])));
      start = comb(base, [o, scale]);
    } else start = parent.end;
    const dir = apply(frame, V(1, 0, 0));
    bones[b.id] = {
      id: b.id, start, frame, end: comb(start, [dir, b.len * scale]),
      axisA: apply(pFrame, V(0, 0, 1)), axisS: apply(mid, V(0, 1, 0)), r0: b.r0 * scale, r1: b.r1 * scale,
    };
  }
  return { root, rootFrame, bones, scale };
}

/** Punto más bajo (y de pantalla más grande) de la criatura, para apoyarla en el suelo. */
export function creatureBottom(def: CreatureDef, sk: CreatureSkeleton) {
  let y = -Infinity;
  for (const b of def.bones) {
    if (b.hidden) continue;
    const s = sk.bones[b.id];
    y = Math.max(y, s.start.y + s.r0, s.end.y + s.r1);
  }
  return y;
}

/** Colocación por defecto: centrada en el marco y apoyada en el suelo (90 % de la altura). */
export function defaultCreaturePlacement(def: CreatureDef, resolution: number, s: CreatureSettings): Pick<Pose, "x" | "y" | "z" | "yaw" | "pitch" | "rotation"> {
  const base = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, rotation: 0, angles: {}, swing: {}, twist: {} } as unknown as Pose;
  const sk = solveCreature(def, base, restCreaturePose(def), s, resolution);
  let x0 = Infinity, x1 = -Infinity;
  for (const b of def.bones) {
    if (b.hidden) continue;
    const q = sk.bones[b.id];
    x0 = Math.min(x0, q.start.x - q.r0, q.end.x - q.r1); x1 = Math.max(x1, q.start.x + q.r0, q.end.x + q.r1);
  }
  let y0 = Infinity, y1 = -Infinity;
  for (const b of def.bones) { if (b.hidden) continue; const q = sk.bones[b.id]; y0 = Math.min(y0, q.start.y - q.r0, q.end.y - q.r1); y1 = Math.max(y1, q.start.y + q.r0, q.end.y + q.r1); }
  const y = def.floats ? resolution / 2 - (y0 + y1) / 2 : resolution * 0.9 - creatureBottom(def, sk);
  return { x: resolution / 2 - (x0 + x1) / 2, y, z: 0, yaw: 0, pitch: 0, rotation: 0 };
}

// ---------- Geometría para dibujar ----------
export type ExtraKit = {
  sk: CreatureSkeleton; U: number; color: (c: number | string) => string;
  cap: (a: Vec3, b: Vec3, r0: number, r1: number, color: number | string, group: number, mat?: MaterialId, ell?: CPrim["ell"]) => void;
  /** Triángulo de dos caras (membranas, aletas): la normal se orienta hacia la cámara. */
  tri: (a: Vec3, b: Vec3, c: Vec3, color: number | string, group: number, mat?: MaterialId) => void;
  /** Punto de un hueso: a lo largo (t, 0-1) y desplazado en su marco (dy abajo, dz de lado; en unidades). */
  at: (id: string, t: number, dy?: number, dz?: number) => Vec3;
  ax: (id: string, k: "x" | "y" | "z") => Vec3;
  lathe: (o: Vec3, axis: Vec3, profile: [number, number][], color: number | string, group: number, mat?: MaterialId, seg?: number) => void;
  pose: CreaturePose;
};

export function creatureGeometry(def: CreatureDef, sk: CreatureSkeleton, s: CreatureSettings, cp: CreaturePose): Geo {
  const prims: CPrim[] = [], tris: CTri[] = [];
  const color = (c: number | string) => (typeof c === "number" ? s.colors[c] ?? s.colors[0] : c);
  const U = sk.scale;
  const farZ = sk.root.z + U * 0.02;
  for (const b of def.bones) {
    if (b.hidden) continue;
    const q = sk.bones[b.id];
    const ell = b.flat ? {
      lat: apply(q.frame, b.flat.axis === "z" ? V(0, 1, 0) : V(0, 0, 1)),
      fwd: apply(q.frame, b.flat.axis === "z" ? V(0, 0, 1) : V(0, 1, 0)), depth: b.flat.depth,
    } : undefined;
    prims.push({ a: q.start, b: q.end, r0: q.r0, r1: q.r1, color: color(b.color ?? 0), group: b.group, mat: b.mat, ell, far: !!b.limb && (q.start.z + q.end.z) / 2 > farZ });
  }
  const k: ExtraKit = {
    sk, U, color, pose: cp,
    cap: (a, b, r0, r1, c, group, mat, ell) => prims.push({ a, b, r0: r0 * U, r1: r1 * U, color: color(c), group, mat, ell }),
    tri: (a, b, c, col, group, mat) => {
      let n = norm(cross(sub(b, a), sub(c, a)));
      if (n.z > 0) n = mulV(n, -1);
      tris.push({ p: [a, b, c], n: [n, n, n], color: color(col), group, mat });
    },
    at: (id, t, dy = 0, dz = 0) => {
      const q = sk.bones[id];
      return comb(lerp(q.start, q.end, t), [apply(q.frame, V(0, 1, 0)), dy * U], [apply(q.frame, V(0, 0, 1)), dz * U]);
    },
    ax: (id, kk) => apply(sk.bones[id].frame, kk === "x" ? V(1, 0, 0) : kk === "y" ? V(0, 1, 0) : V(0, 0, 1)),
    lathe: (o, axis, profile, col, group, mat, seg = 16) => {
      const A = norm(axis), e1 = norm(cross(A, Math.abs(A.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0))), e2 = cross(A, e1);
      const pt = (r: number, h: number, th: number) => comb(o, [A, h * U], [e1, r * U * Math.cos(th)], [e2, r * U * Math.sin(th)]);
      for (let i = 0; i < profile.length - 1; i++) {
        const [r0, h0] = profile[i], [r1, h1] = profile[i + 1];
        const l = Math.hypot(r1 - r0, h1 - h0) || 1, nr = (h1 - h0) / l, nh = -(r1 - r0) / l;
        for (let j = 0; j < seg; j++) {
          const t0 = (j / seg) * Math.PI * 2, t1 = ((j + 1) / seg) * Math.PI * 2;
          const nv = (th: number) => comb(V(0, 0, 0), [A, nh], [e1, nr * Math.cos(th)], [e2, nr * Math.sin(th)]);
          const a = pt(r0, h0, t0), b = pt(r0, h0, t1), c = pt(r1, h1, t1), d = pt(r1, h1, t0);
          if (r0 > 1e-6) tris.push({ p: [a, b, c], n: [nv(t0), nv(t1), nv(t1)], color: color(col), group, mat });
          if (r1 > 1e-6) tris.push({ p: [a, c, d], n: [nv(t0), nv(t1), nv(t0)], color: color(col), group, mat });
        }
      }
    },
  };
  def.extras?.(k);
  return { prims, tris };
}

// ---------- Interacción ----------
export type CreatureHandle = { id: string; label: string; joy?: { h: Axis; v?: Axis }; chain: number; axes: Axis[] };
export const creatureHandles = (def: CreatureDef): CreatureHandle[] =>
  def.bones.filter((b) => b.handle && !b.hidden).map((b) => ({
    id: b.id, label: b.label, joy: b.handle!.joy, chain: b.handle!.chain ?? 1, axes: b.handle!.axes ?? ["a"],
  }));

/** Huesos que se mueven al arrastrar el final de `id`: él y `chain - 1` antepasados (de la raíz a la punta). */
export function creatureChain(def: CreatureDef, id: string, chain: number): string[] {
  const byId = Object.fromEntries(def.bones.map((b) => [b.id, b]));
  const out: string[] = [];
  let cur: string | null = id;
  while (cur && out.length < chain) { out.unshift(cur); cur = byId[cur].parent; }
  return out;
}

/** Gira `id` en un eje para acercar `effector` al punto (mx, my) de la pantalla. */
export function rotateCreatureToward(cp: CreaturePose, sk: CreatureSkeleton, id: string, effector: Vec3, mx: number, my: number, axis: "a" | "s"): CreaturePose {
  const b = sk.bones[id];
  const A = axis === "a" ? b.axisA : b.axisS;
  const pz = Math.abs(A.z) > 0.12 ? effector.z - (A.x * (mx - effector.x) + A.y * (my - effector.y)) / A.z : effector.z;
  const proj = (v: Vec3) => { const k = dot(v, A); return V(v.x - A.x * k, v.y - A.y * k, v.z - A.z * k); };
  const e = proj(sub(effector, b.start)), t = proj(sub(V(mx, my, pz), b.start));
  if (len(e) < 1e-6 || len(t) < 1e-6) return cp;
  const delta = Math.atan2(dot(A, cross(e, t)), dot(e, t));
  return { ...cp, [axis]: { ...cp[axis], [id]: normAngle((cp[axis][id] ?? 0) + delta) } };
}

// ---------- Construcción de esqueletos ----------
type QuadOpts = {
  hips: number; chest: number; r: number;
  neck: { n: number; len: number; r0: number; r1: number; rest: number };
  head: { len: number; r0: number; r1: number; rest: number; jaw?: number };
  ears?: { len: number; r0: number; r1: number; rest: number };
  tail: { n: number; len: number; r0: number; r1: number; rest: number; curl: number; color?: number };
  front: { len: number[]; r: number[]; rest: number[] };
  hind: { len: number[]; r: number[]; rest: number[] };
  w: number; paws?: number;
};

/** Cuadrúpedo genérico. Patas: d/t (delantera/trasera) + d/i (derecha, la cercana / izquierda) + número. */
function quadruped(o: QuadOpts): CBone[] {
  const B: CBone[] = [];
  // La raíz (el punto que se mueve y alrededor del que gira) queda en el centro del cuerpo.
  B.push({ id: "cadera", label: "Cadera", parent: null, offset: [-(o.hips + o.chest) / 2, 0, 0], len: o.hips, r0: o.r * 0.92, r1: o.r, rest: [0, 0, 0], group: 1 });
  B.push({ id: "pecho", label: "Lomo", parent: "cadera", len: o.chest, r0: o.r, r1: o.r * 1.04, rest: [0, 0, 0], group: 1, lim: { a: [-40, 40], s: [-35, 35], t: [-30, 30] }, handle: { axes: ["a", "s"] } });
  let prev = "pecho";
  for (let i = 0; i < o.neck.n; i++) {
    const id = o.neck.n === 1 ? "cuello" : `cuello${i + 1}`;
    const r0 = o.neck.r0 + ((o.neck.r1 - o.neck.r0) * i) / o.neck.n, r1 = o.neck.r0 + ((o.neck.r1 - o.neck.r0) * (i + 1)) / o.neck.n;
    B.push({ id, label: o.neck.n === 1 ? "Cuello" : `Cuello ${i + 1}`, parent: prev, len: o.neck.len, r0, r1, rest: [i === 0 ? o.neck.rest : 0, 0, 0], group: 1,
      lim: { a: [-110, 80], s: [-60, 60], t: [-40, 40] }, handle: { axes: ["a", "s"], chain: i + 1 } });
    prev = id;
  }
  B.push({ id: "cabeza", label: "Cabeza", parent: prev, len: o.head.len, r0: o.head.r0, r1: o.head.r1, rest: [o.head.rest, 0, 0], group: 2,
    lim: { a: [-30, 130], s: [-60, 60], t: [-45, 45] }, handle: { axes: ["a", "s"], chain: o.neck.n + 1 } });
  if (o.head.jaw) B.push({ id: "mandibula", label: "Mandíbula", parent: "cabeza", offset: [o.head.len * 0.3, o.head.r0 * 0.4, 0], len: o.head.jaw, r0: o.head.r1 * 0.85, r1: o.head.r1 * 0.55,
    rest: [6, 0, 0], lim: { a: [0, 45], s: [0, 0], t: [0, 0] }, group: 3, handle: {} });
  if (o.ears) for (const [sd, z] of [["d", -1], ["i", 1]] as const) {
    B.push({ id: `oreja${sd}`, label: `Oreja ${sd === "d" ? "derecha" : "izquierda"}`, parent: "cabeza", offset: [o.head.len * 0.1, -o.head.r0 * 0.55, z * o.head.r0 * 0.55],
      len: o.ears.len, r0: o.ears.r0, r1: o.ears.r1, rest: [o.ears.rest, -z * 15, 0], lim: { a: [-200, 20], s: [-50, 50] }, group: 4, handle: {}, flat: { depth: 0.45, axis: "z" } });
  }
  prev = "cadera";
  for (let i = 0; i < o.tail.n; i++) {
    const id = `cola${i + 1}`;
    const r0 = o.tail.r0 + ((o.tail.r1 - o.tail.r0) * i) / o.tail.n, r1 = o.tail.r0 + ((o.tail.r1 - o.tail.r0) * (i + 1)) / o.tail.n;
    B.push({ id, label: `Cola ${i + 1}`, parent: prev, ...(i === 0 ? { offset: [0, -o.r * 0.3, 0] as [number, number, number] } : {}), len: o.tail.len, r0, r1,
      rest: [i === 0 ? o.tail.rest : o.tail.curl, 0, 0], group: 5, color: o.tail.color, lim: { s: [-70, 70] }, handle: { axes: ["a", "s"], chain: i + 1 } });
    prev = id;
  }
  const leg = (front: boolean, sd: "d" | "i") => {
    const L = front ? o.front : o.hind, z = sd === "d" ? -o.w : o.w;
    const pre = `${front ? "d" : "t"}${sd}`, name = `${front ? "delantera" : "trasera"} ${sd === "d" ? "der." : "izq."}`;
    const names = front ? ["hombro", "codo", "muñeca", "pata"] : ["muslo", "rodilla", "corvejón", "pata"];
    L.len.forEach((ln, i) => {
      const last = i === L.len.length - 1;
      B.push({
        id: `${pre}${i + 1}`, label: `Pata ${name} (${names[i]})`, parent: i === 0 ? (front ? "pecho" : "cadera") : `${pre}${i}`,
        ...(i === 0 ? { offset: [front ? o.chest * 0.82 : o.hips * 0.12, o.r * 0.35, z] as [number, number, number] } : {}),
        len: ln, r0: L.r[i], r1: L.r[i + 1] ?? L.r[i] * 0.85, rest: [L.rest[i], 0, 0], group: front ? (sd === "d" ? 6 : 7) : (sd === "d" ? 8 : 9),
        lim: i === 0 ? { a: front ? [20, 175] : [-40, 140], s: [-45, 45], t: [-30, 30] } : { a: [-175, 175], s: [-15, 15], t: [-10, 10] },
        color: last && o.paws !== undefined ? o.paws : undefined, limb: true,
        handle: { chain: Math.min(i + 1, 3) },
      });
    });
  };
  for (const sd of ["d", "i"] as const) { leg(true, sd); leg(false, sd); }
  return B;
}

/** Ojos (esfera con brillo) y hocico, sobre la cabeza. */
function headDetails(k: ExtraKit, opts: { eye: [number, number, number]; eyeR: number; nose?: number; noseColor?: number | string; group?: number }) {
  for (const z of [-1, 1]) {
    const e = k.at("cabeza", opts.eye[0], opts.eye[1], z * opts.eye[2]);
    k.cap(e, e, opts.eyeR, opts.eyeR, 2, 10, "plastico");
  }
  if (opts.nose) { const n = k.at("cabeza", 1, -0.005); k.cap(n, n, opts.nose, opts.nose, opts.noseColor ?? 2, 11, "plastico"); }
}

// ---------- Catálogo ----------
const PERRO: CreatureDef = {
  id: "perro", label: "Perro", cat: "animales", unit: 0.5,
  colors: ["#b8814a", "#f1e3cf", "#1a1414"], colorLabels: ["Pelo", "Pecho y patas", "Ojos y nariz"],
  bones: quadruped({
    hips: 0.3, chest: 0.3, r: 0.135,
    neck: { n: 1, len: 0.17, r0: 0.09, r1: 0.08, rest: -50 },
    head: { len: 0.25, r0: 0.1, r1: 0.05, rest: 62, jaw: 0.15 },
    ears: { len: 0.11, r0: 0.04, r1: 0.022, rest: -125 },
    tail: { n: 4, len: 0.085, r0: 0.035, r1: 0.02, rest: -145, curl: 12 },
    front: { len: [0.2, 0.21, 0.08], r: [0.058, 0.043, 0.036, 0.035], rest: [105, -15, -70] },
    hind: { len: [0.21, 0.17, 0.1, 0.07], r: [0.08, 0.05, 0.038, 0.035, 0.035], rest: [60, 60, -50, -55] },
    w: 0.08, paws: 1,
  }),
  extras: (k) => headDetails(k, { eye: [0.32, -0.035, 0.055], eyeR: 0.016, nose: 0.022 }),
  poses: [
    { id: "pie", label: "De pie", spec: {} },
    { id: "sentado", label: "Sentado", spec: {
      cadera: { a: -38 }, pecho: { a: -8 }, cuello: { a: -20 }, cabeza: { a: 72 },
      dd1: { a: 143 }, dd2: { a: -8 }, di1: { a: 143 }, di2: { a: -8 },
      td1: { a: 48 }, td2: { a: 150 }, td3: { a: -160 }, td4: { a: -10 }, ti1: { a: 48 }, ti2: { a: 150 }, ti3: { a: -160 }, ti4: { a: -10 },
      cola1: { a: -170 }, cola2: { a: 8 }, cola3: { a: 8 }, cola4: { a: 8 } } },
    { id: "tumbado", label: "Tumbado", spec: {
      dd1: { a: 62 }, dd2: { a: -62 }, dd3: { a: 0 }, di1: { a: 62 }, di2: { a: -62 }, di3: { a: 0 },
      td1: { a: 12 }, td2: { a: 160 }, td3: { a: -160 }, td4: { a: -10 }, ti1: { a: 12 }, ti2: { a: 160 }, ti3: { a: -160 }, ti4: { a: -10 },
      cuello: { a: -35 }, cabeza: { a: 50 }, cola1: { a: -178 }, cola2: { a: 5 }, cola3: { a: 5 }, cola4: { a: 5 } } },
    { id: "correr", label: "Corriendo", spec: {
      pecho: { a: 6 }, cuello: { a: -30 }, cabeza: { a: 40 },
      dd1: { a: 45 }, dd2: { a: -5 }, dd3: { a: -40 }, di1: { a: 125 }, di2: { a: 30 }, di3: { a: -10 },
      td1: { a: 125 }, td2: { a: 25 }, td3: { a: -20 }, td4: { a: -30 }, ti1: { a: 35 }, ti2: { a: 95 }, ti3: { a: -85 }, ti4: { a: -40 },
      orejad: { a: -165 }, orejai: { a: -165 }, cola1: { a: -175 }, cola2: { a: 0 }, cola3: { a: 0 }, cola4: { a: 0 } } },
    { id: "saltar", label: "Saltando", spec: {
      cadera: { a: -15 }, pecho: { a: -5 }, cuello: { a: -40 }, cabeza: { a: 50 },
      dd1: { a: 40 }, dd2: { a: -20 }, dd3: { a: -40 }, di1: { a: 50 }, di2: { a: -25 }, di3: { a: -40 },
      td1: { a: 140 }, td2: { a: 10 }, td3: { a: -10 }, td4: { a: -20 }, ti1: { a: 130 }, ti2: { a: 15 }, ti3: { a: -15 }, ti4: { a: -20 },
      cola1: { a: -165 }, orejad: { a: -170 }, orejai: { a: -170 } } },
    { id: "ladrar", label: "Ladrando", spec: { cuello: { a: -70 }, cabeza: { a: 70 }, mandibula: { a: 38 }, pecho: { a: -4 }, cola1: { a: -125 }, dd1: { a: 112 }, di1: { a: 98 } } },
    { id: "olfatear", label: "Olfateando", spec: { cuello: { a: 15 }, cabeza: { a: 45 }, pecho: { a: 8 }, dd1: { a: 100 }, dd2: { a: -25 }, di1: { a: 112 }, cola1: { a: -150 }, orejad: { a: -100 }, orejai: { a: -100 } } },
  ],
};

const GATO: CreatureDef = {
  id: "gato", label: "Gato", cat: "animales", unit: 0.62,
  colors: ["#8a8f99", "#e9e6e0", "#d6b32a"], colorLabels: ["Pelo", "Pecho y patas", "Ojos"],
  bones: quadruped({
    hips: 0.24, chest: 0.23, r: 0.1,
    neck: { n: 1, len: 0.09, r0: 0.07, r1: 0.065, rest: -45 },
    head: { len: 0.12, r0: 0.09, r1: 0.06, rest: 52, jaw: 0.06 },
    ears: { len: 0.075, r0: 0.04, r1: 0.006, rest: -105 },
    tail: { n: 6, len: 0.075, r0: 0.03, r1: 0.02, rest: -125, curl: -6 },
    front: { len: [0.13, 0.14, 0.055], r: [0.042, 0.032, 0.029, 0.028], rest: [105, -15, -70] },
    hind: { len: [0.14, 0.1, 0.085, 0.045], r: [0.06, 0.038, 0.03, 0.028, 0.028], rest: [60, 60, -50, -55] },
    w: 0.062, paws: 1,
  }),
  extras: (k) => {
    headDetails(k, { eye: [0.42, -0.03, 0.045], eyeR: 0.017, nose: 0.012, noseColor: "#c7777a" });
    // Bigotes
    for (const z of [-1, 1]) for (const dy of [-0.004, 0.008]) {
      const a = k.at("cabeza", 0.92, 0.012, z * 0.03);
      k.cap(a, comb(a, [k.ax("cabeza", "x"), k.U * 0.02], [k.ax("cabeza", "z"), z * k.U * 0.07], [k.ax("cabeza", "y"), dy * k.U]), 0.002, 0.0015, "#f4f4f4", 12);
    }
  },
  poses: [
    { id: "pie", label: "De pie", spec: {} },
    { id: "sentado", label: "Sentado", spec: {
      cadera: { a: -45 }, pecho: { a: -10 }, cuello: { a: -15 }, cabeza: { a: 70 },
      dd1: { a: 150 }, dd2: { a: -5 }, di1: { a: 150 }, di2: { a: -5 },
      td1: { a: 55 }, td2: { a: 155 }, td3: { a: -165 }, td4: { a: -10 }, ti1: { a: 55 }, ti2: { a: 155 }, ti3: { a: -165 }, ti4: { a: -10 },
      cola1: { a: -175 }, cola2: { a: 10 }, cola3: { a: 15 }, cola4: { a: 15 }, cola5: { a: 15 }, cola6: { a: 15 } } },
    { id: "tumbado", label: "Tumbado", spec: {
      dd1: { a: 65 }, dd2: { a: -65 }, dd3: { a: 0 }, di1: { a: 65 }, di2: { a: -65 }, di3: { a: 0 },
      td1: { a: 15 }, td2: { a: 160 }, td3: { a: -160 }, td4: { a: -10 }, ti1: { a: 15 }, ti2: { a: 160 }, ti3: { a: -160 }, ti4: { a: -10 },
      cuello: { a: -30 }, cabeza: { a: 45 }, cola1: { a: -178 }, cola2: { a: 12 }, cola3: { a: 12 }, cola4: { a: 12 }, cola5: { a: 12 }, cola6: { a: 12 } } },
    { id: "acechar", label: "Acechando", spec: {
      pecho: { a: 4 }, cuello: { a: -5 }, cabeza: { a: 10 },
      dd1: { a: 140 }, dd2: { a: -100 }, dd3: { a: -30 }, di1: { a: 130 }, di2: { a: -95 }, di3: { a: -30 },
      td1: { a: 25 }, td2: { a: 140 }, td3: { a: -115 }, td4: { a: -40 }, ti1: { a: 25 }, ti2: { a: 140 }, ti3: { a: -115 }, ti4: { a: -40 },
      cola1: { a: -178 }, cola2: { a: 3 }, cola3: { a: 3 }, cola4: { a: -3 }, cola5: { a: -10 }, cola6: { a: -15 }, orejad: { a: -150 }, orejai: { a: -150 } } },
    { id: "erizado", label: "Erizado", spec: {
      cadera: { a: -12 }, pecho: { a: 24 }, cuello: { a: -30 }, cabeza: { a: 40 }, mandibula: { a: 30 },
      dd1: { a: 90 }, dd2: { a: -10 }, di1: { a: 95 }, td1: { a: 85 }, td2: { a: 40 }, ti1: { a: 80 },
      cola1: { a: -80 }, cola2: { a: -5 }, cola3: { a: -5 }, cola4: { a: 0 }, cola5: { a: 10 }, cola6: { a: 20 }, orejad: { a: -170 }, orejai: { a: -170 } } },
    { id: "saltar", label: "Saltando", spec: {
      cadera: { a: -15 }, cuello: { a: -40 }, cabeza: { a: 55 },
      dd1: { a: 40 }, dd2: { a: -20 }, dd3: { a: -40 }, di1: { a: 50 }, di2: { a: -25 }, di3: { a: -40 },
      td1: { a: 140 }, td2: { a: 10 }, td3: { a: -10 }, td4: { a: -20 }, ti1: { a: 130 }, ti2: { a: 15 }, ti3: { a: -15 }, ti4: { a: -20 },
      cola1: { a: -160 }, cola2: { a: 0 }, cola3: { a: 0 }, cola4: { a: 0 }, cola5: { a: 0 }, cola6: { a: 0 } } },
  ],
};

const CABALLO: CreatureDef = {
  id: "caballo", label: "Caballo", cat: "animales", unit: 0.4,
  colors: ["#7a4a28", "#24160e", "#120c08"], colorLabels: ["Pelaje", "Crin, cola y cascos", "Ojos"],
  bones: quadruped({
    hips: 0.4, chest: 0.42, r: 0.2,
    neck: { n: 2, len: 0.21, r0: 0.13, r1: 0.085, rest: -62 },
    head: { len: 0.38, r0: 0.095, r1: 0.062, rest: 108 },
    ears: { len: 0.08, r0: 0.03, r1: 0.008, rest: -120 },
    tail: { n: 3, len: 0.15, r0: 0.045, r1: 0.065, rest: -165, curl: -40, color: 1 },
    front: { len: [0.28, 0.33, 0.24, 0.07], r: [0.085, 0.058, 0.038, 0.034, 0.046], rest: [105, -15, 0, -40] },
    hind: { len: [0.26, 0.29, 0.25, 0.07], r: [0.105, 0.065, 0.04, 0.034, 0.046], rest: [60, 65, -30, -55] },
    w: 0.11, paws: 1,
  }).map((b) => (b.id === "cuello2" ? { ...b, rest: [8, 0, 0] as [number, number, number] } : b)),
  extras: (k) => {
    headDetails(k, { eye: [0.2, -0.045, 0.06], eyeR: 0.016 });
    // Crin: mechones aplanados a lo largo del cuello
    for (const id of ["cuello1", "cuello2"]) for (const t of [0.05, 0.4, 0.75]) {
      const a = k.at(id, t, -0.09), b = comb(a, [k.ax(id, "y"), -k.U * 0.06], [k.ax(id, "x"), -k.U * 0.06]);
      k.cap(a, b, 0.03, 0.012, 1, 12, undefined, { lat: k.ax(id, "x"), fwd: k.ax(id, "z"), depth: 0.35 });
    }
    const fl = k.at("cabeza", 0.05, -0.08);
    k.cap(fl, comb(fl, [k.ax("cabeza", "x"), k.U * 0.06], [k.ax("cabeza", "y"), -k.U * 0.02]), 0.025, 0.01, 1, 12);
  },
  poses: [
    { id: "pie", label: "De pie", spec: {} },
    { id: "paso", label: "Al paso", spec: {
      dd1: { a: 85 }, dd2: { a: -10 }, di1: { a: 125 }, di2: { a: 30 }, di3: { a: 60 }, di4: { a: -60 },
      td1: { a: 45 }, td2: { a: 70 }, ti1: { a: 75 }, ti2: { a: 60 }, ti3: { a: -15 }, cola1: { a: -130 } } },
    { id: "galope", label: "Al galope", spec: {
      pecho: { a: 4 }, cuello1: { a: -40 }, cabeza: { a: 90 },
      dd1: { a: 50 }, dd2: { a: -15 }, dd3: { a: -10 }, di1: { a: 120 }, di2: { a: 60 }, di3: { a: 50 }, di4: { a: -40 },
      td1: { a: 115 }, td2: { a: 40 }, td3: { a: -10 }, ti1: { a: 30 }, ti2: { a: 100 }, ti3: { a: -70 },
      cola1: { a: -160 }, cola2: { a: 15 }, cola3: { a: 10 } } },
    { id: "encabritado", label: "Encabritado", spec: {
      cadera: { a: -48 }, pecho: { a: -6 }, cuello1: { a: -40 }, cabeza: { a: 85 },
      dd1: { a: 120 }, dd2: { a: -110 }, dd3: { a: 70 }, dd4: { a: -20 }, di1: { a: 135 }, di2: { a: -120 }, di3: { a: 80 }, di4: { a: -20 },
      td1: { a: 105 }, td2: { a: 35 }, td3: { a: -25 }, td4: { a: -60 }, ti1: { a: 95 }, ti2: { a: 45 }, ti3: { a: -30 }, ti4: { a: -60 },
      cola1: { a: -175 }, cola2: { a: 30 } } },
    { id: "pastar", label: "Pastando", spec: { cuello1: { a: 40 }, cuello2: { a: 20 }, cabeza: { a: 60 }, dd1: { a: 98 }, di1: { a: 110 } } },
  ],
};

// ---------- Pájaro ----------
const PAJARO: CreatureDef = {
  id: "pajaro", label: "Pájaro", cat: "animales", unit: 0.75,
  colors: ["#3f78c2", "#f2a33a", "#111111"], colorLabels: ["Plumas", "Pico y patas", "Ojos"],
  bones: [
    { id: "cuerpo", label: "Cuerpo", parent: null, offset: [-0.13, 0, 0], len: 0.26, r0: 0.06, r1: 0.105, rest: [-22, 0, 0], group: 1 },
    { id: "cuello", label: "Cuello", parent: "cuerpo", len: 0.07, r0: 0.06, r1: 0.05, rest: [-50, 0, 0], group: 1, lim: { a: [-120, 90], s: [-70, 70] }, handle: { axes: ["a", "s"] } },
    { id: "cabeza", label: "Cabeza", parent: "cuello", len: 0.07, r0: 0.062, r1: 0.05, rest: [62, 0, 0], group: 2, lim: { a: [-60, 120], s: [-80, 80], t: [-60, 60] }, handle: { axes: ["a", "s"], chain: 2 } },
    { id: "pico", label: "Pico (inferior)", parent: "cabeza", offset: [0.085, 0.012, 0], len: 0.075, r0: 0.018, r1: 0.003, rest: [8, 0, 0], color: 1, group: 3, lim: { a: [0, 40], s: [0, 0], t: [0, 0] }, handle: {} },
    { id: "cola", label: "Cola", parent: "cuerpo", offset: [0, -0.02, 0], len: 0.07, r0: 0.05, r1: 0.03, rest: [178, 0, 0], group: 1, lim: { a: [120, 230], s: [-40, 40] }, handle: { axes: ["a", "s"] } },
    ...(["d", "i"] as const).flatMap((sd): CBone[] => {
      const z = sd === "d" ? -1 : 1, g = sd === "d" ? 4 : 5, side = sd === "d" ? "der." : "izq.";
      return [
        { id: `ala${sd}1`, label: `Ala ${side} (hombro)`, parent: "cuerpo", offset: [0.2, -0.05, z * 0.07], len: 0.1, r0: 0.04, r1: 0.032, rest: [165, 0, 0], group: g, limb: true,
          lim: { a: [-120, 200], s: [-110, 110] }, handle: { axes: ["a", "s"] } },
        { id: `ala${sd}2`, label: `Ala ${side} (codo)`, parent: `ala${sd}1`, len: 0.12, r0: 0.03, r1: 0.024, rest: [-160, 0, 0], group: g, limb: true, lim: { a: [-170, 20], s: [-30, 30] }, handle: { chain: 2 } },
        { id: `ala${sd}3`, label: `Ala ${side} (punta)`, parent: `ala${sd}2`, len: 0.1, r0: 0.022, r1: 0.012, rest: [165, 0, 0], group: g, limb: true, lim: { a: [-20, 175], s: [-30, 30] }, handle: { chain: 3 } },
        { id: `pata${sd}1`, label: `Pata ${side} (muslo)`, parent: "cuerpo", offset: [0.1, 0.07, z * 0.035], len: 0.07, r0: 0.035, r1: 0.022, rest: [100, 0, 0], group: 6, limb: true, lim: { a: [20, 170], s: [-40, 40] }, handle: {} },
        { id: `pata${sd}2`, label: `Pata ${side} (tarso)`, parent: `pata${sd}1`, len: 0.1, r0: 0.012, r1: 0.011, rest: [-35, 0, 0], color: 1, group: 7, limb: true, lim: { a: [-120, 60] }, handle: { chain: 2 } },
        { id: `pata${sd}3`, label: `Pata ${side} (dedos)`, parent: `pata${sd}2`, len: 0.06, r0: 0.009, r1: 0.006, rest: [-70, 0, 0], color: 1, group: 7, limb: true, lim: { a: [-150, 20] }, handle: { chain: 3 } },
      ];
    }),
  ],
  extras: (k) => {
    const h = "cabeza";
    for (const z of [-1, 1]) { const e = k.at(h, 0.6, -0.018, z * 0.045); k.cap(e, e, 0.013, 0.013, 2, 10, "plastico"); }
    // Pico superior: sale de delante de la cabeza
    const b0 = k.at(h, 1.15, 0.004);
    k.cap(b0, comb(b0, [k.ax(h, "x"), k.U * 0.085], [k.ax(h, "y"), k.U * 0.016]), 0.024, 0.003, 1, 3);
    // Plumas de las alas: apuntan hacia atrás desde el borde del ala; las primarias, más abiertas hacia la punta.
    const back = mulV(apply(k.sk.rootFrame, V(1, 0, 0)), -1);
    for (const sd of ["d", "i"]) {
      const g = sd === "d" ? 4 : 5;
      for (const [id, n, l0, l1, spread] of [[`ala${sd}2`, 4, 0.12, 0.14, 0], [`ala${sd}3`, 5, 0.15, 0.19, 0.8]] as [string, number, number, number, number][]) {
        const A = k.ax(id, "x");
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n, p = k.at(id, t);
          const dir = norm(add(mulV(back, 1 - spread * t), mulV(A, spread * t)));
          k.cap(p, comb(p, [dir, k.U * (l0 + (l1 - l0) * t)]), 0.022, 0.012, i % 2 ? 0 : "#2f5f9e", g, undefined, { lat: perpTo(k.ax(id, "y"), dir), fwd: norm(cross(dir, perpTo(k.ax(id, "y"), dir))), depth: 0.3 });
        }
      }
    }
    // Abanico de la cola
    const c = k.sk.bones.cola;
    for (let i = -2; i <= 2; i++) {
      const dir = norm(comb(k.ax("cola", "x"), [k.ax("cola", "z"), i * 0.22]));
      k.cap(c.end, comb(c.end, [dir, k.U * (0.16 - Math.abs(i) * 0.012)]), 0.024, 0.016, i % 2 ? 0 : "#2f5f9e", 8, undefined, { lat: k.ax("cola", "z"), fwd: k.ax("cola", "y"), depth: 0.3 });
    }
    // Dedo trasero de cada pata
    for (const sd of ["d", "i"]) { const p = k.sk.bones[`pata${sd}2`].end; k.cap(p, comb(p, [k.ax(`pata${sd}3`, "x"), -k.U * 0.035]), 0.008, 0.005, 1, 7); }
  },
  poses: [
    { id: "posado", label: "Posado", spec: {} },
    { id: "abiertas", label: "Alas abiertas", spec: {
      alad1: { a: 75, s: 75 }, alad2: { a: 10 }, alad3: { a: 5 }, alai1: { a: 75, s: -75 }, alai2: { a: 10 }, alai3: { a: 5 }, cuello: { a: -55 }, cabeza: { a: 65 }, cola: { a: 185 } } },
    { id: "vuelo_arriba", label: "Volando (arriba)", spec: {
      cuerpo: { a: -5 }, alad1: { a: -40, s: 70 }, alad2: { a: 15 }, alad3: { a: 15 }, alai1: { a: -40, s: -70 }, alai2: { a: 15 }, alai3: { a: 15 },
      cuello: { a: -20 }, cabeza: { a: 25 }, patad1: { a: 150 }, patad2: { a: -60 }, patai1: { a: 150 }, patai2: { a: -60 }, cola: { a: 180 } } },
    { id: "vuelo_abajo", label: "Volando (abajo)", spec: {
      cuerpo: { a: -5 }, alad1: { a: 100, s: 70 }, alad2: { a: -20 }, alad3: { a: -10 }, alai1: { a: 100, s: -70 }, alai2: { a: -20 }, alai3: { a: -10 },
      cuello: { a: -20 }, cabeza: { a: 25 }, patad1: { a: 150 }, patad2: { a: -60 }, patai1: { a: 150 }, patai2: { a: -60 }, cola: { a: 180 } } },
    { id: "picotear", label: "Picoteando", spec: { cuerpo: { a: 15 }, cuello: { a: 30 }, cabeza: { a: 50 }, cola: { a: 160 }, patad1: { a: 75 }, patai1: { a: 75 } } },
    { id: "cantar", label: "Cantando", spec: { cuerpo: { a: -35 }, cuello: { a: -55 }, cabeza: { a: 30 }, pico: { a: 32 }, cola: { a: 195 }, patad1: { a: 120 }, patai1: { a: 120 } } },
  ],
};
function perpTo(v: Vec3, n: Vec3) { return norm(sub(v, mulV(n, dot(v, n)))); }

// ---------- Dragón ----------
const DRAGON: CreatureDef = {
  id: "dragon", label: "Dragón", cat: "fantasia", unit: 0.4,
  colors: ["#3e7a43", "#d6b25a", "#ffcf33"], colorLabels: ["Escamas", "Alas, cuernos y garras", "Ojos"],
  bones: [
    ...quadruped({
      hips: 0.32, chest: 0.34, r: 0.14,
      neck: { n: 3, len: 0.13, r0: 0.095, r1: 0.065, rest: -55 },
      head: { len: 0.24, r0: 0.085, r1: 0.05, rest: 75, jaw: 0.17 },
      tail: { n: 7, len: 0.11, r0: 0.075, r1: 0.014, rest: -178, curl: 4 },
      front: { len: [0.18, 0.19, 0.07], r: [0.062, 0.047, 0.04, 0.044], rest: [105, -15, -70] },
      hind: { len: [0.21, 0.17, 0.1, 0.07], r: [0.088, 0.056, 0.043, 0.044, 0.044], rest: [60, 60, -50, -55] },
      w: 0.095, paws: 1,
    }),
    ...(["d", "i"] as const).flatMap((sd): CBone[] => {
      const z = sd === "d" ? -1 : 1, g = sd === "d" ? 13 : 14, side = sd === "d" ? "der." : "izq.";
      return [
        { id: `ala${sd}1`, label: `Ala ${side} (hombro)`, parent: "pecho", offset: [0.2, -0.11, z * 0.1], len: 0.26, r0: 0.038, r1: 0.03, rest: [-125, -z * 25, 0], group: g, limb: true,
          lim: { a: [-200, 40], s: [-110, 110] }, handle: { axes: ["a", "s"] } },
        { id: `ala${sd}2`, label: `Ala ${side} (codo)`, parent: `ala${sd}1`, len: 0.3, r0: 0.03, r1: 0.022, rest: [105, 0, 0], group: g, limb: true, lim: { a: [-20, 170], s: [-60, 60] }, handle: { chain: 2 } },
        ...[0, 1, 2].map((i): CBone => ({
          id: `ala${sd}${i + 3}`, label: `Ala ${side} (dedo ${i + 1})`, parent: `ala${sd}2`, len: [0.44, 0.38, 0.3][i], r0: 0.016, r1: 0.006,
          rest: [[165, 145, 125][i], 0, 0], group: g, limb: true, lim: { a: [-120, 200], s: [-85, 85] }, handle: { axes: ["a", "s"] },
        })),
      ];
    }),
  ],
  extras: (k) => {
    headDetails(k, { eye: [0.32, -0.045, 0.048], eyeR: 0.017 });
    // Cuernos hacia atrás
    for (const z of [-1, 1]) {
      const a = k.at("cabeza", 0.08, -0.07, z * 0.04);
      k.cap(a, comb(a, [k.ax("cabeza", "x"), -k.U * 0.1], [k.ax("cabeza", "y"), -k.U * 0.07], [k.ax("cabeza", "z"), z * k.U * 0.02]), 0.022, 0.003, 1, 15);
    }
    // Púas a lo largo del lomo y la cola
    const spine = ["cuello1", "cuello2", "cuello3", "pecho", "cadera", "cola1", "cola2", "cola3", "cola4", "cola5", "cola6"];
    spine.forEach((id, i) => {
      const q = k.sk.bones[id], r = (q.r0 + q.r1) / 2 / k.U;
      const up = perpTo(apply(k.sk.rootFrame, V(0, -1, 0)), k.ax(id, "x"));
      for (const t of id === "pecho" || id === "cadera" ? [0.25, 0.75] : [0.5]) {
        const p = comb(k.at(id, t), [up, r * k.U * 0.85]);
        const h = 0.055 * (1 - i / (spine.length + 2));
        k.cap(p, comb(p, [up, h * k.U], [k.ax(id, "x"), -h * 0.4 * k.U * (id.startsWith("cola") ? -1 : 1)]), 0.02, 0.003, 1, 15);
      }
    });
    // Membrana de las alas: entre los dedos (con el borde festoneado) y hasta el costado.
    for (const sd of ["d", "i"]) {
      const g = sd === "d" ? 16 : 17;
      const W = k.sk.bones[`ala${sd}2`].end, S = k.sk.bones[`ala${sd}1`].start;
      const tips = [3, 4, 5].map((i) => k.sk.bones[`ala${sd}${i}`].end);
      const body = k.at("cadera", 0.35, -0.09, sd === "d" ? -0.07 : 0.07);
      const pts = [...tips, body];
      for (let i = 0; i < pts.length - 1; i++) {
        const m = lerp(lerp(pts[i], pts[i + 1], 0.5), W, 0.3);
        k.tri(W, pts[i], m, 1, g); k.tri(W, m, pts[i + 1], 1, g);
      }
      k.tri(W, body, S, 1, g);
      k.tri(S, k.sk.bones[`ala${sd}1`].end, W, 1, g);
    }
  },
  poses: [
    { id: "pie", label: "De pie", spec: {} },
    { id: "alas", label: "Alas abiertas", spec: {
      // Calculadas: brazos hacia fuera y arriba, dedos abiertos hacia atrás (la membrana queda detrás del brazo).
      alad1: { a: -83, s: 43 }, alad2: { a: 5, s: 33 }, alad3: { a: -23, s: 12 }, alad4: { a: -60, s: 24 }, alad5: { a: -94, s: 34 }, alai1: { a: -83, s: -43 }, alai2: { a: 5, s: -32 }, alai3: { a: -23, s: -11 }, alai4: { a: -60, s: -23 }, alai5: { a: -94, s: -34 },
      cuello1: { a: -60 }, cuello2: { a: -10 }, cabeza: { a: 70 } } },
    { id: "rugir", label: "Rugiendo", spec: {
      cadera: { a: -12 }, cuello1: { a: -50 }, cuello2: { a: -20 }, cuello3: { a: -15 }, cabeza: { a: 55 }, mandibula: { a: 42 },
      alad1: { a: -110, s: 45 }, alad2: { a: 60 }, alai1: { a: -110, s: -45 }, alai2: { a: 60 },
      dd1: { a: 120 }, dd2: { a: -60 }, dd3: { a: -40 }, cola1: { a: -170 }, cola2: { a: -8 }, cola3: { a: -8 } } },
    { id: "volar", label: "Volando", spec: {
      cuello1: { a: -20 }, cuello2: { a: 0 }, cuello3: { a: 0 }, cabeza: { a: 25 },
      // Calculadas: alas estiradas del todo, casi horizontales, con los dedos abiertos hacia atrás.
      alad1: { a: -25, s: 75 }, alad2: { a: 2, s: 9 }, alad3: { a: -7, s: 20 }, alad4: { a: -27, s: 51 }, alad5: { a: -78, s: 69 }, alai1: { a: -25, s: -74 }, alai2: { a: 2, s: -8 }, alai3: { a: -7, s: -20 }, alai4: { a: -27, s: -50 }, alai5: { a: -78, s: -69 },
      dd1: { a: 150 }, dd2: { a: -100 }, di1: { a: 150 }, di2: { a: -100 }, td1: { a: 140 }, td2: { a: 20 }, ti1: { a: 140 }, ti2: { a: 20 },
      cola1: { a: 180 }, cola2: { a: 0 }, cola3: { a: 0 }, cola4: { a: 0 }, cola5: { a: 0 }, cola6: { a: 0 }, cola7: { a: 0 } } },
    { id: "sentado", label: "Sentado", spec: {
      cadera: { a: -35 }, pecho: { a: -10 }, cuello1: { a: -15 }, cuello2: { a: 5 }, cabeza: { a: 65 },
      dd1: { a: 140 }, dd2: { a: -8 }, di1: { a: 140 }, di2: { a: -8 },
      td1: { a: 45 }, td2: { a: 150 }, td3: { a: -160 }, td4: { a: -10 }, ti1: { a: 45 }, ti2: { a: 150 }, ti3: { a: -160 }, ti4: { a: -10 },
      cola1: { a: -175, s: 30 }, cola2: { s: 30 }, cola3: { s: 30 }, cola4: { s: 30 }, cola5: { s: 30 }, cola6: { s: 30 }, cola7: { s: 30 } } },
  ],
};

// ---------- Serpiente ----------
const SNAKE_N = 14, SNAKE_L = 0.08;
const snakeR = (i: number) => { const t = i / (SNAKE_N - 1); return 0.016 + 0.05 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) - (t > 0.85 ? (t - 0.85) * 0.05 : 0); };
const SERPIENTE: CreatureDef = {
  id: "serpiente", label: "Serpiente", cat: "animales", unit: 0.55,
  colors: ["#5f8f3a", "#d9c46a", "#141414"], colorLabels: ["Escamas", "Dibujo", "Ojos"],
  bones: [
    ...Array.from({ length: SNAKE_N }, (_, i): CBone => ({
      id: `seg${i + 1}`, label: i === 0 ? "Punta de la cola" : `Cuerpo ${i + 1}`, parent: i === 0 ? null : `seg${i}`,
      ...(i === 0 ? { offset: [-(SNAKE_N * SNAKE_L) / 2, 0, 0] as [number, number, number] } : {}),
      len: SNAKE_L, r0: snakeR(i), r1: snakeR(i + 1), rest: [0, 0, 0], group: 1 + (i % 2), flat: { depth: 0.85, axis: "y" },
      lim: i === 0 ? undefined : { a: [-60, 60], s: [-60, 60], t: [-20, 20] },
      handle: i === 0 ? undefined : { axes: ["s", "a"], chain: Math.min(i, i >= SNAKE_N - 3 ? 9 : 4) },
    })),
    { id: "cabeza", label: "Cabeza", parent: `seg${SNAKE_N}`, len: 0.11, r0: 0.058, r1: 0.04, rest: [0, 0, 0], group: 3, flat: { depth: 0.65, axis: "y" },
      lim: { a: [-70, 70], s: [-70, 70], t: [-30, 30] }, handle: { axes: ["s", "a"], chain: 10 } },
    { id: "mandibula", label: "Mandíbula", parent: "cabeza", offset: [0.015, 0.018, 0], len: 0.085, r0: 0.03, r1: 0.018, rest: [4, 0, 0], group: 4, flat: { depth: 0.5, axis: "y" },
      lim: { a: [0, 75], s: [0, 0], t: [0, 0] }, handle: {} },
  ],
  extras: (k) => {
    for (const z of [-1, 1]) { const e = k.at("cabeza", 0.45, -0.026, z * 0.038); k.cap(e, e, 0.013, 0.013, 2, 10, "plastico"); }
    // Dibujo: manchas en el lomo
    for (let i = 2; i < SNAKE_N; i++) {
      const id = `seg${i + 1}`, r = snakeR(i);
      const p = k.at(id, 0.5, -r * 0.8);
      k.cap(p, p, r * 0.55, r * 0.55, 1, 5 + (i % 2), undefined, { lat: k.ax(id, "z"), fwd: k.ax(id, "y"), depth: 0.35 });
    }
    // Lengua bífida
    const t0 = k.at("cabeza", 1.05, 0.012);
    const t1 = comb(t0, [k.ax("cabeza", "x"), k.U * 0.05]);
    k.cap(t0, t1, 0.005, 0.004, "#d8323c", 7);
    for (const z of [-1, 1]) k.cap(t1, comb(t1, [k.ax("cabeza", "x"), k.U * 0.025], [k.ax("cabeza", "z"), z * k.U * 0.015]), 0.004, 0.002, "#d8323c", 7);
    // Colmillos con la boca abierta
    if ((k.pose.a.mandibula ?? 0) > 0.35) for (const z of [-1, 1]) {
      const f = k.at("cabeza", 0.75, 0.02, z * 0.018);
      k.cap(f, comb(f, [k.ax("cabeza", "y"), k.U * 0.03]), 0.006, 0.002, "#f4f1e6", 8);
    }
  },
  poses: [
    { id: "recta", label: "Estirada", spec: {} },
    { id: "ondulada", label: "Ondulada", spec: Object.fromEntries(Array.from({ length: SNAKE_N }, (_, i) => [`seg${i + 1}`, { s: i === 0 ? 0 : Math.round(34 * Math.sin(i * 0.85)) }])) },
    { id: "enroscada", label: "Enroscada", spec: {
      ...Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`seg${i + 1}`, { s: i === 0 ? 0 : 33 }])),
      seg12: { s: 20, a: -35 }, seg13: { a: -30 }, seg14: { a: -15 }, cabeza: { a: 70, s: -25 } } },
    { id: "cobra", label: "Erguida", spec: {
      seg2: { s: 25 }, seg3: { s: 25 }, seg4: { s: 25 }, seg5: { s: 25 }, seg6: { s: 20 },
      seg8: { a: -12 }, seg9: { a: -22 }, seg10: { a: -22 }, seg11: { a: -14 }, seg12: { a: -6 }, seg13: { a: 6 }, seg14: { a: 15 }, cabeza: { a: 40 } } },
    { id: "ataque", label: "Atacando", spec: {
      seg2: { s: 30 }, seg3: { s: 30 }, seg4: { s: 30 }, seg5: { s: -20 }, seg6: { s: -30 },
      seg9: { a: -35 }, seg10: { a: -30 }, seg11: { a: 25 }, seg12: { a: 35 }, seg13: { a: 10 }, seg14: { a: -15 }, cabeza: { a: -10 }, mandibula: { a: 65 } } },
  ],
};

// ---------- Araña ----------
const ARANA: CreatureDef = {
  id: "arana", label: "Araña", cat: "animales", unit: 0.8,
  colors: ["#3b2f28", "#c9a46a", "#d62b2b"], colorLabels: ["Cuerpo", "Dibujo", "Ojos"],
  bones: [
    { id: "cefalotorax", label: "Cefalotórax", parent: null, offset: [-0.06, 0, 0], len: 0.14, r0: 0.07, r1: 0.06, rest: [0, 0, 0], group: 1, flat: { depth: 0.75, axis: "y" } },
    { id: "abdomen", label: "Abdomen", parent: "cefalotorax", offset: [0.01, -0.01, 0], len: 0.18, r0: 0.075, r1: 0.112, rest: [195, 0, 0], group: 2,
      lim: { a: [140, 250], s: [-40, 40], t: [-30, 30] }, handle: { axes: ["a", "s"] } },
    ...(["d", "i"] as const).flatMap((sd) => [0, 1, 2, 3].flatMap((i): CBone[] => {
      const z = sd === "d" ? -1 : 1, g = sd === "d" ? 3 : 4, yaw = [38, 72, 108, 145][i];
      const pre = `p${sd}${i + 1}`, name = `Pata ${i + 1} ${sd === "d" ? "der." : "izq."}`;
      return [
        { id: `${pre}a`, label: `${name} (base)`, parent: "cefalotorax", offset: [0.11 - i * 0.03, 0.025, z * 0.035], len: 0.035, r0: 0.022, r1: 0.022,
          rest: [0, -z * yaw, 0], lim: { a: [0, 0], t: [0, 0] }, group: g, limb: true },
        { id: `${pre}b`, label: `${name} (fémur)`, parent: `${pre}a`, len: 0.24, r0: 0.024, r1: 0.019, rest: [-58, 0, 0], group: g, limb: true,
          lim: { a: [-130, 40], s: [-35, 35], t: [-10, 10] }, handle: { axes: ["a", "s"] } },
        { id: `${pre}c`, label: `${name} (tibia)`, parent: `${pre}b`, len: 0.23, r0: 0.018, r1: 0.013, rest: [105, 0, 0], group: g, limb: true, lim: { a: [-10, 170], s: [-10, 10] }, handle: { chain: 2 } },
        { id: `${pre}d`, label: `${name} (punta)`, parent: `${pre}c`, len: 0.17, r0: 0.012, r1: 0.005, rest: [35, 0, 0], group: g, limb: true, lim: { a: [-40, 130], s: [-10, 10] }, handle: { chain: 3 } },
      ];
    })),
    ...(["d", "i"] as const).map((sd): CBone => ({
      id: `palpo${sd}`, label: `Pedipalpo ${sd === "d" ? "der." : "izq."}`, parent: "cefalotorax", offset: [0.13, 0.03, (sd === "d" ? -1 : 1) * 0.025], len: 0.075, r0: 0.014, r1: 0.011,
      rest: [45, sd === "d" ? 22 : -22, 0], group: 5, lim: { a: [-60, 120], s: [-50, 50] }, handle: { axes: ["a", "s"] },
    })),
  ],
  extras: (k) => {
    // Ojos (ocho), quelíceros y dibujo del abdomen
    const eyes: [number, number, number][] = [[0.93, -0.03, 0.012], [0.93, -0.03, -0.012], [0.86, -0.045, 0.028], [0.86, -0.045, -0.028], [0.8, -0.05, 0.016], [0.8, -0.05, -0.016], [0.75, -0.052, 0.034], [0.75, -0.052, -0.034]];
    eyes.forEach(([t, y, z], i) => { const e = k.at("cefalotorax", t, y, z); k.cap(e, e, i < 2 ? 0.011 : 0.008, i < 2 ? 0.011 : 0.008, 2, 10, "plastico"); });
    for (const z of [-1, 1]) {
      const a = k.at("cefalotorax", 1.05, 0.02, z * 0.017);
      k.cap(a, comb(a, [k.ax("cefalotorax", "y"), k.U * 0.045], [k.ax("cefalotorax", "x"), -k.U * 0.01]), 0.013, 0.004, 0, 11);
    }
    for (const [t, w] of [[0.45, 0.05], [0.7, 0.045], [0.9, 0.03]] as [number, number][]) {
      const p = k.at("abdomen", t, 0.1 * (1 - t * 0.4));
      const up = mulV(k.ax("abdomen", "y"), 1);
      k.cap(comb(p, [up, 0]), comb(p, [up, 0]), w, w, 1, 12, undefined, { lat: k.ax("abdomen", "z"), fwd: k.ax("abdomen", "y"), depth: 0.3 });
    }
    // Rodillas con anillo de color
    for (const sd of ["d", "i"]) for (let i = 1; i <= 4; i++) { const p = k.sk.bones[`p${sd}${i}c`].start; k.cap(p, p, 0.02, 0.02, 1, sd === "d" ? 3 : 4); }
  },
  poses: [
    { id: "quieta", label: "Quieta", spec: {} },
    { id: "amenaza", label: "Amenazando", spec: {
      abdomen: { a: 205 }, pd1b: { a: -110, s: 10 }, pd1c: { a: 50 }, pd1d: { a: 20 }, pi1b: { a: -110, s: -10 }, pi1c: { a: 50 }, pi1d: { a: 20 },
      pd2b: { a: -80 }, pd2c: { a: 90 }, pi2b: { a: -80 }, pi2c: { a: 90 }, palpod: { a: -10 }, palpoi: { a: -10 },
      pd3b: { a: -40 }, pd4b: { a: -40 }, pi3b: { a: -40 }, pi4b: { a: -40 } } },
    { id: "andar", label: "Caminando", spec: {
      pd1b: { s: 18 }, pi1b: { s: -18 }, pd2b: { s: -18, a: -45 }, pi2b: { s: 18, a: -65 }, pd3b: { s: 18, a: -65 }, pi3b: { s: -18, a: -45 }, pd4b: { s: -18 }, pi4b: { s: 18 } } },
    { id: "agazapada", label: "Agazapada", spec: Object.fromEntries(["d", "i"].flatMap((sd) => [1, 2, 3, 4].flatMap((i) => [[`p${sd}${i}b`, { a: -25 }], [`p${sd}${i}c`, { a: 130 }], [`p${sd}${i}d`, { a: 40 }]]))) },
    { id: "encogida", label: "Encogida", spec: Object.fromEntries(["d", "i"].flatMap((sd) => [1, 2, 3, 4].flatMap((i) => [[`p${sd}${i}b`, { a: -100 }], [`p${sd}${i}c`, { a: 160 }], [`p${sd}${i}d`, { a: 110 }]]))) },
  ],
};

// ---------- Peces ----------
type FishOpts = { body: number; r: number; head: number; headR: [number, number]; tail: [number, number, number]; flat: number; fin: { dorsal: number; caudal: [number, number]; pect: number }; shark?: boolean };
function fishBones(o: FishOpts): CBone[] {
  const fl = { depth: o.flat, axis: "z" as const };
  const tr = [o.r * 0.95, o.r * 0.62, o.r * 0.32, o.r * 0.2];
  return [
    { id: "cuerpo", label: "Cuerpo", parent: null, offset: [-o.body * 0.4, 0, 0], len: o.body, r0: o.r, r1: o.r * 0.97, rest: [0, 0, 0], group: 1, flat: fl },
    { id: "cabeza", label: "Cabeza", parent: "cuerpo", len: o.head, r0: o.headR[0], r1: o.headR[1], rest: [o.shark ? 4 : 0, 0, 0], group: 1, flat: fl,
      lim: { a: [-30, 30], s: [-35, 35], t: [-20, 20] }, handle: { axes: ["s", "a"] } },
    { id: "boca", label: o.shark ? "Mandíbula" : "Boca", parent: "cabeza", offset: o.shark ? [o.head * 0.18, o.headR[0] * 0.5, 0] : [o.head * 0.75, o.headR[1] * 0.6, 0],
      len: o.shark ? o.head * 0.62 : o.head * 0.33, r0: o.shark ? o.headR[0] * 0.42 : o.headR[1] * 0.45, r1: o.shark ? o.headR[1] * 0.9 : o.headR[1] * 0.35, rest: [8, 0, 0],
      lim: { a: [0, o.shark ? 45 : 50], s: [0, 0], t: [0, 0] }, group: 3, color: o.shark ? 1 : 0, flat: o.shark ? { depth: 0.7, axis: "z" } : undefined, handle: {} },
    ...[0, 1, 2].map((i): CBone => ({
      id: `cola${i + 1}`, label: `Cola ${i + 1}`, parent: i === 0 ? "cuerpo" : `cola${i}`, ...(i === 0 ? { offset: [0, 0, 0] as [number, number, number] } : {}),
      len: o.tail[i], r0: tr[i], r1: tr[i + 1], rest: [i === 0 ? 180 : 0, 0, 0], group: 1, flat: fl,
      lim: i === 0 ? { a: [150, 210], s: [-40, 40], t: [-15, 15] } : { a: [-30, 30], s: [-50, 50], t: [-15, 15] }, handle: { axes: ["s", "a"], chain: i + 1 },
    })),
    ...(["d", "i"] as const).map((sd): CBone => ({
      id: `aleta${sd}`, label: `Aleta ${sd === "d" ? "der." : "izq."}`, parent: "cuerpo", offset: [o.body * 0.8, o.r * 0.45, (sd === "d" ? -1 : 1) * o.r * o.flat * 0.75],
      len: o.fin.pect, r0: o.r * 0.1, r1: o.r * 0.05, rest: [145, sd === "d" ? 28 : -28, 0], group: 4, color: 1, limb: true, lim: { a: [60, 210], s: [-80, 80] }, handle: { axes: ["a", "s"] },
    })),
  ];
}
function fishFins(k: ExtraKit, o: FishOpts) {
  const up = apply(k.sk.rootFrame, V(0, -1, 0)), fwd = apply(k.sk.rootFrame, V(1, 0, 0));
  const rOf = (id: string, t: number) => { const q = k.sk.bones[id]; return (q.r0 + (q.r1 - q.r0) * t) / k.U; };
  const top = (id: string, t: number, k2 = 0.95) => comb(k.at(id, t), [up, rOf(id, t) * k2 * k.U]);
  const bot = (id: string, t: number, k2 = 0.95) => comb(k.at(id, t), [up, -rOf(id, t) * k2 * k.U]);
  // Dorsal
  const d0 = top("cuerpo", 0.85), d1 = top("cola1", 0.35);
  const dTip = comb(lerp(d0, d1, o.shark ? 0.35 : 0.5), [up, o.fin.dorsal * k.U], [fwd, -o.fin.dorsal * 0.35 * k.U]);
  k.tri(d0, dTip, d1, 1, 20);
  if (o.shark) { const e0 = top("cola2", 0.3), e1 = top("cola2", 0.75); k.tri(e0, comb(lerp(e0, e1, 0.4), [up, 0.05 * k.U], [fwd, -0.03 * k.U]), e1, 1, 20); }
  // Anal y pélvicas
  const a0 = bot("cola1", 0.2), a1 = bot("cola1", 0.7);
  k.tri(a0, comb(lerp(a0, a1, 0.5), [up, -o.fin.dorsal * 0.45 * k.U], [fwd, -0.04 * k.U]), a1, 1, 21);
  // Caudal: lóbulos arriba y abajo desde el final de la cola (el del tiburón, más largo arriba).
  const q = k.sk.bones.cola3, x = k.ax("cola3", "x"), u = perpTo(up, x);
  const B = q.end, [cu, cl] = o.fin.caudal;
  const tipU = comb(B, [x, cu * 0.8 * k.U], [u, cu * k.U]), tipL = comb(B, [x, cl * 0.8 * k.U], [u, -cl * k.U]);
  const notch = comb(B, [x, Math.min(cu, cl) * 0.35 * k.U]);
  k.tri(comb(B, [u, rOf("cola3", 1) * k.U]), tipU, notch, 1, 22);
  k.tri(comb(B, [u, -rOf("cola3", 1) * k.U]), notch, tipL, 1, 22);
  k.tri(comb(B, [u, rOf("cola3", 1) * k.U]), notch, comb(B, [u, -rOf("cola3", 1) * k.U]), 1, 22);
  // Pectorales: abanico detrás de cada aleta
  for (const sd of ["d", "i"]) {
    const f = k.sk.bones[`aleta${sd}`];
    k.tri(f.start, f.end, comb(f.start, [fwd, -o.fin.pect * 0.7 * k.U], [up, -o.fin.pect * 0.15 * k.U]), 1, 23);
  }
}
const PEZ_O: FishOpts = { body: 0.16, r: 0.12, head: 0.12, headR: [0.105, 0.05], tail: [0.13, 0.11, 0.07], flat: 0.45, fin: { dorsal: 0.1, caudal: [0.14, 0.14], pect: 0.09 } };
const PEZ: CreatureDef = {
  id: "pez", label: "Pez", cat: "animales", unit: 0.75, floats: true,
  colors: ["#ec7a26", "#f7b95c", "#151515"], colorLabels: ["Escamas", "Aletas", "Ojos"],
  bones: fishBones(PEZ_O),
  extras: (k) => {
    for (const z of [-1, 1]) {
      const e = k.at("cabeza", 0.32, -0.025, z * 0.042); k.cap(e, e, 0.026, 0.026, "#f4f4f4", 10, "plastico");
      const p = k.at("cabeza", 0.36, -0.025, z * 0.058); k.cap(p, p, 0.015, 0.015, 2, 11, "plastico");
    }
    fishFins(k, PEZ_O);
  },
  poses: [
    { id: "nadar", label: "Nadando", spec: { cola1: { s: 8 }, cola2: { s: 10 }, cola3: { s: 10 } } },
    { id: "coletazo", label: "Coletazo", spec: { cabeza: { s: -12 }, cola1: { s: 25 }, cola2: { s: 35 }, cola3: { s: 35 }, aletad: { s: 45 }, aletai: { s: -10 } } },
    { id: "girar", label: "Girando", spec: { cabeza: { s: 25 }, cola1: { s: -20 }, cola2: { s: -25 }, cola3: { s: -15 } } },
    { id: "boca", label: "Boca abierta", spec: { boca: { a: 45 }, aletad: { a: 110 }, aletai: { a: 110 } } },
    { id: "saltar", label: "Saltando", spec: { cabeza: { a: -20 }, cola1: { a: 200 }, cola2: { a: 25 }, cola3: { a: 25 } } },
  ],
};
const TIB_O: FishOpts = { body: 0.3, r: 0.15, head: 0.3, headR: [0.14, 0.035], tail: [0.22, 0.2, 0.12], flat: 0.78, fin: { dorsal: 0.26, caudal: [0.3, 0.16], pect: 0.24 }, shark: true };
const TIBURON: CreatureDef = {
  id: "tiburon", label: "Tiburón", cat: "animales", unit: 0.42, floats: true,
  colors: ["#6b7f8e", "#e8eef2", "#111111"], colorLabels: ["Lomo", "Vientre", "Ojos"],
  bones: fishBones(TIB_O),
  extras: (k) => {
    const up = apply(k.sk.rootFrame, V(0, -1, 0));
    // Vientre claro (contrasombreado)
    for (const [id, t0, t1, r] of [["cabeza", 0.05, 0.6, 0.09], ["cuerpo", 0, 1, 0.12], ["cola1", 0, 0.8, 0.09]] as [string, number, number, number][]) {
      const q = k.sk.bones[id];
      const off = (t: number) => comb(lerp(q.start, q.end, t), [up, -((q.r0 + (q.r1 - q.r0) * t) * 0.42)]);
      k.cap(off(t0), off(t1), r, r * 0.8, 1, 24, undefined, { lat: k.ax(id, "y"), fwd: k.ax(id, "z"), depth: TIB_O.flat });
    }
    for (const z of [-1, 1]) {
      const e = k.at("cabeza", 0.3, -0.035, z * 0.085); k.cap(e, e, 0.013, 0.013, 2, 10, "plastico");
      // Branquias
      for (let i = 0; i < 4; i++) {
        const g = k.at("cabeza", 0.02 + i * 0.045, -0.02, z * 0.105);
        k.cap(g, comb(g, [up, -k.U * 0.06], [apply(k.sk.rootFrame, V(1, 0, 0)), k.U * 0.01]), 0.004, 0.004, "#3d4a55", 11);
      }
    }
    // Dientes con la boca abierta
    if ((k.pose.a.boca ?? 0) > 0.25) for (let i = 0; i < 6; i++) for (const z of [-1, 1]) {
      const t = 0.3 + i * 0.1;
      const a = k.at("cabeza", t, 0.07 - t * 0.03, z * 0.04 * (1 - t * 0.6));
      k.cap(a, comb(a, [up, -k.U * 0.022]), 0.007, 0.002, "#f6f4ec", 25);
      const b = k.at("boca", i / 6 + 0.1, -0.03, z * 0.035 * (1 - i / 8));
      k.cap(b, comb(b, [up, k.U * 0.02]), 0.006, 0.002, "#f6f4ec", 25);
    }
    fishFins(k, TIB_O);
  },
  poses: [
    { id: "nadar", label: "Nadando", spec: { cola1: { s: 6 }, cola2: { s: 10 }, cola3: { s: 12 } } },
    { id: "coletazo", label: "Coletazo", spec: { cabeza: { s: -10 }, cola1: { s: 22 }, cola2: { s: 32 }, cola3: { s: 35 } } },
    { id: "ataque", label: "Atacando", spec: { cabeza: { a: -18 }, boca: { a: 42 }, cola1: { a: 192 }, cola2: { a: 10 }, aletad: { a: 120 }, aletai: { a: 120 } } },
    { id: "girar", label: "Girando", spec: { cabeza: { s: 28 }, cola1: { s: -22 }, cola2: { s: -28 }, cola3: { s: -20 } } },
  ],
};

// ---------- Brazo robótico ----------
const BRAZO: CreatureDef = {
  id: "brazo", label: "Brazo robótico", cat: "maquinas", unit: 0.72,
  colors: ["#f28c28", "#3a3d46", "#ffcc00"], colorLabels: ["Carcasa", "Articulaciones", "Detalles"],
  bones: [
    { id: "base", label: "Base (giro)", parent: null, len: 0.1, r0: 0.11, r1: 0.1, rest: [-90, 0, 0], group: 1, lim: { a: [-90, -90], s: [0, 0] }, handle: { joy: { h: "t" } } },
    { id: "hombro", label: "Hombro", parent: "base", len: 0.4, r0: 0.062, r1: 0.054, rest: [35, 0, 0], group: 2, flat: { depth: 0.75, axis: "z" }, lim: { a: [-115, 115], s: [0, 0], t: [0, 0] }, handle: {} },
    { id: "codo", label: "Codo", parent: "hombro", len: 0.35, r0: 0.05, r1: 0.044, rest: [100, 0, 0], group: 3, flat: { depth: 0.75, axis: "z" }, lim: { a: [-155, 155], s: [0, 0], t: [0, 0] }, handle: { chain: 2 } },
    { id: "muneca", label: "Muñeca", parent: "codo", len: 0.1, r0: 0.04, r1: 0.038, rest: [-30, 0, 0], group: 4, lim: { a: [-130, 130], s: [0, 0], t: [0, 0] }, handle: { chain: 3 } },
    { id: "giro", label: "Giro de la muñeca", parent: "muneca", len: 0.05, r0: 0.036, r1: 0.036, rest: [0, 0, 0], color: 1, mat: "metal", group: 5, lim: { a: [0, 0], s: [0, 0] }, handle: { joy: { h: "t" } } },
    { id: "pinzaa", label: "Pinza (arriba)", parent: "giro", offset: [0.05, -0.026, 0], len: 0.09, r0: 0.014, r1: 0.009, rest: [-14, 0, 0], color: 1, mat: "metal", group: 6, lim: { a: [-45, 6], s: [0, 0], t: [0, 0] }, handle: {} },
    { id: "pinzab", label: "Pinza (abajo)", parent: "giro", offset: [0.05, 0.026, 0], len: 0.09, r0: 0.014, r1: 0.009, rest: [14, 0, 0], color: 1, mat: "metal", group: 7, lim: { a: [-6, 45], s: [0, 0], t: [0, 0] }, handle: {} },
  ],
  extras: (k) => {
    const b = k.sk.bones.base;
    k.lathe(b.start, k.ax("base", "x"), [[0, 0], [0.19, 0], [0.19, 0.03], [0.15, 0.04], [0, 0.045]], 1, 8, "metal", 20);
    // Franja de aviso en la base
    k.lathe(comb(b.start, [k.ax("base", "x"), k.U * 0.06]), k.ax("base", "x"), [[0.105, 0], [0.105, 0.02]], 2, 9, undefined, 18);
    // Articulaciones: discos a los lados de cada bisagra
    for (const [id, r] of [["hombro", 0.07], ["codo", 0.058], ["muneca", 0.046]] as [string, number][]) {
      const p = k.sk.bones[id].start, z = k.ax(id, "z");
      k.lathe(comb(p, [z, -r * 0.9 * k.U]), z, [[0, 0], [r, 0], [r, r * 1.8], [0, r * 1.8]], 1, 10, "metal", 16);
      const cz = comb(p, [z, -r * 0.95 * k.U]);
      k.cap(cz, cz, r * 0.35, r * 0.35, 2, 11, "plastico");
    }
    // Cable a lo largo del brazo
    const c0 = k.at("hombro", 0.15, 0.065), c1 = k.at("hombro", 0.9, 0.06), c2 = k.at("codo", 0.2, 0.055);
    k.cap(c0, c1, 0.008, 0.008, "#1b1b1f", 12); k.cap(c1, c2, 0.008, 0.008, "#1b1b1f", 12);
    // Piloto luminoso
    const led = k.at("codo", 0.85, -0.045);
    k.cap(led, led, 0.012, 0.012, 2, 13, "luz");
  },
  poses: [
    { id: "reposo", label: "Reposo", spec: {} },
    { id: "alcanzar", label: "Alcanzar", spec: { hombro: { a: 62 }, codo: { a: 35 }, muneca: { a: -5 } } },
    { id: "arriba", label: "Arriba", spec: { hombro: { a: 0 }, codo: { a: 8 }, muneca: { a: 0 } } },
    { id: "recoger", label: "Recoger del suelo", spec: { hombro: { a: 75 }, codo: { a: 95 }, muneca: { a: 40 }, pinzaa: { a: -35 }, pinzab: { a: 35 } } },
    { id: "plegado", label: "Plegado", spec: { hombro: { a: -25 }, codo: { a: 150 }, muneca: { a: -100 } } },
    { id: "girado", label: "Girado", spec: { base: { t: 70 }, hombro: { a: 55 }, codo: { a: 50 }, muneca: { a: 10 }, giro: { t: 90 } } },
    { id: "cerrar", label: "Pinza cerrada", spec: { pinzaa: { a: 4 }, pinzab: { a: -4 } } },
  ],
};

export const CREATURES: CreatureDef[] = [PERRO, GATO, CABALLO, PAJARO, SERPIENTE, ARANA, PEZ, TIBURON, DRAGON, BRAZO];
export const CREATURE_BY_ID = Object.fromEntries(CREATURES.map((c) => [c.id, c])) as Record<CreatureId, CreatureDef>;
export const defaultCreatureSettings = (id: CreatureId): CreatureSettings => ({ size: 1, colors: [...CREATURE_BY_ID[id].colors] });
