// Objetos (sin articulaciones): recipientes, elementos, rocas y objetos pequeños.
// Se construyen en coordenadas locales (x derecha, y hacia abajo, z hacia dentro; origen en la base del objeto,
// altura ≈ 1) con dos tipos de primitivas que entiende el renderizador:
// - cápsulas/esferas (como el cuerpo) y
// - mallas de triángulos (recipientes hechos por revolución, facetas de rocas y gemas, monedas, cartas).
// Llama y rayo son efectos planos que siempre miran a la cámara (solo admiten rotación en el plano).

import type { MaterialId } from "./render";
import { orientMatrix, type Orientation, type Vec3 } from "./model";
import { liquidMesh, vesselProfile, type Waves } from "./liquid";

export type PropId =
  | "vaso" | "copa" | "botella" | "jarron" | "jarra" | "pocion" | "frasco"
  | "llama" | "rayo" | "burbuja"
  | "piedra" | "roca" | "diamante" | "cuarzo"
  | "moneda" | "carta";

export type PropCategory = "recipientes" | "elementos" | "rocas" | "objetos";
export const PROP_CATEGORIES: { id: PropCategory; label: string }[] = [
  { id: "recipientes", label: "Recipientes" },
  { id: "elementos", label: "Elementos" },
  { id: "rocas", label: "Rocas y gemas" },
  { id: "objetos", label: "Objetos" },
];

type PropDef = {
  id: PropId; label: string; cat: PropCategory;
  color: string; color2: string;
  /** Qué es cada color en el panel. */
  colorLabel: string; color2Label?: string;
  liquid?: boolean; // tiene nivel de líquido
  corked?: boolean; // lleva tapón (se puede quitar)
  glow?: boolean; // por defecto brilla (material Luz)
  canGlow?: boolean; // ofrece la opción de brillar
  seeded?: boolean; // tiene variantes aleatorias ("Otra forma")
  billboard?: boolean;
};

export const PROPS: PropDef[] = [
  { id: "vaso", label: "Vaso", cat: "recipientes", color: "#cfe9ff", color2: "#5aa9e6", colorLabel: "Cristal", color2Label: "Líquido", liquid: true, canGlow: true },
  { id: "copa", label: "Copa", cat: "recipientes", color: "#e6f3ff", color2: "#8e1b3a", colorLabel: "Cristal", color2Label: "Líquido", liquid: true, canGlow: true },
  { id: "botella", label: "Botella", cat: "recipientes", color: "#5f9e5a", color2: "#c58a2e", colorLabel: "Cristal", color2Label: "Líquido", liquid: true, corked: true, canGlow: true },
  { id: "jarron", label: "Jarrón", cat: "recipientes", color: "#3c6fb0", color2: "#e8d9a8", colorLabel: "Cerámica", color2Label: "Franja" },
  { id: "jarra", label: "Jarra", cat: "recipientes", color: "#d9d2c3", color2: "#5a3518", colorLabel: "Cerámica", color2Label: "Líquido", liquid: true },
  { id: "pocion", label: "Poción", cat: "recipientes", color: "#d8ecff", color2: "#e0306a", colorLabel: "Cristal", color2Label: "Líquido", liquid: true, corked: true, glow: true, canGlow: true },
  { id: "frasco", label: "Frasco", cat: "recipientes", color: "#d8ecff", color2: "#43c46a", colorLabel: "Cristal", color2Label: "Líquido", liquid: true, corked: true, glow: true, canGlow: true },
  { id: "llama", label: "Llama", cat: "elementos", color: "#ff6a1a", color2: "#ffd23a", colorLabel: "Exterior", color2Label: "Interior", seeded: true, billboard: true },
  { id: "rayo", label: "Rayo", cat: "elementos", color: "#bfe6ff", color2: "#8fd0ff", colorLabel: "Rayo", color2Label: "Ramas", seeded: true, billboard: true },
  { id: "burbuja", label: "Burbuja", cat: "elementos", color: "#a8dcff", color2: "#ffffff", colorLabel: "Pompa", color2Label: "Brillo" },
  { id: "piedra", label: "Piedra", cat: "rocas", color: "#8a857c", color2: "#6c675f", colorLabel: "Piedra", seeded: true },
  { id: "roca", label: "Roca", cat: "rocas", color: "#6f6a63", color2: "#4f6b3a", colorLabel: "Roca", color2Label: "Musgo", seeded: true },
  { id: "diamante", label: "Diamante", cat: "rocas", color: "#9be8ff", color2: "#ffffff", colorLabel: "Gema", canGlow: true },
  { id: "cuarzo", label: "Cristal de cuarzo", cat: "rocas", color: "#c58cff", color2: "#6f6a63", colorLabel: "Cristal", color2Label: "Base", seeded: true, canGlow: true },
  { id: "moneda", label: "Moneda", cat: "objetos", color: "#e8b53a", color2: "#b9822a", colorLabel: "Metal" },
  { id: "carta", label: "Carta", cat: "objetos", color: "#d22b3a", color2: "#2f4fa0", colorLabel: "Palo", color2Label: "Reverso" },
];
export const PROP_BY_ID = Object.fromEntries(PROPS.map((p) => [p.id, p])) as Record<PropId, PropDef>;

/** Estado de animación de los efectos (llama, rayo, burbuja). Se simula mientras se mantiene el botón derecho. */
export type PropAnim = {
  t: number; // tiempo (s)
  lean: { x: number; y: number }; // inclinación por inercia (al contrario del movimiento), en alturas del objeto
  stretch: number; // estiramiento por la velocidad
  wobble: { s: number; v: number; dx: number; dy: number }; // deformación elástica (burbuja)
  /** Oleaje del líquido: inclinación de su superficie (en el mundo, x y z) y su velocidad. */
  slosh: { x: number; z: number; vx: number; vz: number };
  /** Ondas de la superficie (modos superiores), con sus velocidades, y la aceleración del fotograma anterior. */
  waves: { ring: number; ringV: number; b: { x: number; z: number; vx: number; vz: number }; q: { c: number; s: number; vc: number; vs: number }; ripple: number; prev: { x: number; y: number; z: number } };
};
export const restAnim = (): PropAnim => ({
  t: 0, lean: { x: 0, y: 0 }, stretch: 0, wobble: { s: 0, v: 0, dx: 1, dy: 0 }, slosh: { x: 0, z: 0, vx: 0, vz: 0 },
  waves: { ring: 0, ringV: 0, b: { x: 0, z: 0, vx: 0, vz: 0 }, q: { c: 0, s: 0, vc: 0, vs: 0 }, ripple: 0, prev: { x: 0, y: 0, z: 0 } },
});
/** Lo que se mueve todavía el líquido (0 = en calma). */
export function liquidEnergy(a: PropAnim) {
  const w = a.waves, sl = a.slosh;
  return Math.hypot(sl.x, sl.z) + Math.hypot(sl.vx, sl.vz) / 11 + Math.abs(w.ring) + Math.abs(w.ringV) / 16 + Math.hypot(w.b.x, w.b.z) + Math.hypot(w.b.vx, w.b.vz) / 19
    + Math.hypot(w.q.c, w.q.s) + Math.hypot(w.q.vc, w.q.vs) / 14;
}
/** Ondas para dibujar el líquido de un recipiente con esta orientación. */
export function liquidWaves(orient: Orientation, a: PropAnim): Waves {
  const w = a.waves;
  return { M: orientMatrix(orient), ring: w.ring, b: { x: w.b.x, z: w.b.z }, q: { c: w.q.c, s: w.q.s }, ripple: w.ripple, t: a.t };
}
/** Líquido derramado (en el mundo, píxeles del sprite): gotas que caen y charcos en el suelo. vol en px³. */
export type Spill = { drops: { p: Vec3; v: Vec3; vol: number }[]; puddles: { x: number; y: number; z: number; vol: number; seed: number; age?: number }[] };
export const emptySpill = (): Spill => ({ drops: [], puddles: [] });
/** Grosor de un charco, en alturas de objeto. */
export const PUDDLE_THICK = 0.012;

/** Objetos que se animan con el botón derecho (los efectos y los recipientes con líquido). */
export const ANIMATED: PropId[] = ["llama", "rayo", "burbuja", "vaso", "copa", "botella", "jarra", "pocion", "frasco"];

/**
 * Dirección "arriba" para el líquido, en coordenadas locales del recipiente: la vertical del mundo, inclinada por
 * el oleaje. Así el líquido queda horizontal aunque el recipiente se gire.
 */
export function liquidUp(orient: Orientation, anim?: PropAnim): Vec3 {
  const sx = anim?.slosh.x ?? 0, sz = anim?.slosh.z ?? 0;
  const l = Math.hypot(sx, 1, sz);
  const n = V(sx / l, -1 / l, sz / l); // en el mundo (y hacia abajo)
  const m = orientMatrix(orient); // local → mundo; la inversa es la traspuesta
  return V(m[0] * n.x + m[3] * n.y + m[6] * n.z, m[1] * n.x + m[4] * n.y + m[7] * n.z, m[2] * n.x + m[5] * n.y + m[8] * n.z);
}

/**
 * Avanza la animación dt segundos. vel: velocidad del objeto en pantalla (alturas del objeto por segundo).
 * Muelles amortiguados: la llama se inclina hacia atrás al moverla y vuelve a erguirse; la pompa oscila.
 */
export function stepAnim(a: PropAnim, dt: number, vel: { x: number; y: number; z?: number }, accel: { x: number; y: number; z?: number }): PropAnim {
  const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
  const target = { x: clamp(-vel.x * 0.22, 0.9), y: clamp(-vel.y * 0.22, 0.6) };
  const k = 1 - Math.exp(-dt * 7);
  const speed = Math.hypot(vel.x, vel.y);
  const am = Math.hypot(accel.x, accel.y);
  // Pompa: la aceleración la deforma; el muelle la devuelve oscilando.
  const w = a.wobble;
  // Equilibrio: algo estirada mientras se mueve; los cambios bruscos de velocidad la hacen vibrar.
  const eq = Math.min(0.18, speed * 0.08);
  let v = w.v + (-90 * (w.s - eq) - 5 * w.v) * dt + Math.min(am, 60) * dt * 4;
  const s = clamp(w.s + v * dt, 0.35);
  if (Math.abs(s) >= 0.35) v = 0;
  // Oleaje: la superficie tiende a inclinarse según la aceleración horizontal (gravedad efectiva g − a, con g ≈ 49
  // alturas de objeto/s², un objeto de unos 20 cm) y oscila alrededor de esa inclinación con poca amortiguación.
  const G = 49, w2 = 120, damp = 2.2;
  const sl = a.slosh;
  const eqx = clamp(accel.x / G, 0.9), eqz = clamp((accel.z ?? 0) / G, 0.9);
  let svx = sl.vx + (-w2 * (sl.x - eqx) - damp * sl.vx) * dt, svz = sl.vz + (-w2 * (sl.z - eqz) - damp * sl.vz) * dt;
  const sx = clamp(sl.x + svx * dt, 1.2), sz = clamp(sl.z + svz * dt, 1.2);
  if (Math.abs(sx) >= 1.2) svx = 0;
  if (Math.abs(sz) >= 1.2) svz = 0;
  // Modos superiores (más rápidos y algo más amortiguados): el segundo vaivén sigue a la aceleración con menos
  // fuerza; los cambios bruscos de aceleración (tirones, frenazos) hacen saltar el centro y deforman en silla;
  // la aceleración vertical sube o hunde el centro.
  const wv = a.waves;
  const ax = accel.x, az = accel.z ?? 0;
  const jx = ax - wv.prev.x, jz = az - wv.prev.z, jm = Math.min(4, Math.hypot(jx, jz) / G);
  const osc = (x: number, v: number, eq: number, ww: number, dd: number) => { const nv = v + (-ww * (x - eq) - dd * v) * dt; return [x + nv * dt, nv]; };
  const [bx, bvx] = osc(wv.b.x, wv.b.vx, clamp(ax / G, 0.9) * 0.18, 340, 4.5);
  const [bz, bvz] = osc(wv.b.z, wv.b.vz, clamp(az / G, 0.9) * 0.18, 340, 4.5);
  // Vertical: al subir de golpe la gravedad efectiva aumenta y el centro se hunde; al frenar, salta.
  const jy = clamp((accel.y - wv.prev.y) / G, 4);
  const [ring, ringV] = osc(wv.ring, wv.ringV + jm * 1.1 + jy * 0.9, clamp(accel.y / G, 0.8) * 0.3, 260, 4);
  const ph = Math.atan2(jz, jx) * 2;
  const [qc, qvc] = osc(wv.q.c, wv.q.vc + jm * 0.7 * Math.cos(ph), 0, 200, 4);
  const [qs, qvs] = osc(wv.q.s, wv.q.vs + jm * 0.7 * Math.sin(ph), 0, 200, 4);
  const lim = (v: number) => clamp(v, 0.3);
  const waves = {
    ring: lim(ring), ringV, b: { x: lim(bx), z: lim(bz), vx: bvx, vz: bvz }, q: { c: lim(qc), s: lim(qs), vc: qvc, vs: qvs },
    ripple: 0, prev: { x: ax, y: accel.y, z: az },
  };
  // Ondulaciones pequeñas: mientras el líquido se mueve (o el recipiente) la superficie riela; en calma, plana.
  const e = liquidEnergy({ ...a, slosh: { x: sx, z: sz, vx: svx, vz: svz }, waves });
  waves.ripple = Math.min(0.045, e * 0.06 + speed * 0.012);
  return {
    waves,
    slosh: { x: sx, z: sz, vx: svx, vz: svz },
    t: a.t + dt,
    lean: { x: a.lean.x + (target.x - a.lean.x) * k, y: a.lean.y + (target.y - a.lean.y) * k },
    stretch: a.stretch + (Math.min(1, speed * 0.25) - a.stretch) * k,
    wobble: { s, v, dx: am > 0.5 ? accel.x : speed > 0.05 ? vel.x : w.dx, dy: am > 0.5 ? accel.y : speed > 0.05 ? vel.y : w.dy },
  };
}

/** fill: fracción del volumen del recipiente ocupada por el líquido. cork: lleva puesto el tapón. */
export type PropSettings = { size: number; color: string; color2: string; fill: number; glow: boolean; seed: number; cork: boolean };
export const defaultPropSettings = (id: PropId): PropSettings => {
  const d = PROP_BY_ID[id];
  return { size: 1, color: d.color, color2: d.color2, fill: 0.6, glow: !!d.glow, seed: 1, cork: !!d.corked };
};

/** Primitivas en coordenadas locales. `part` agrupa piezas para los contornos interiores. */
export type PropPrim = { a: Vec3; b: Vec3; r0: number; r1: number; color: string; mat: MaterialId; part: number; ell?: { lat: Vec3; fwd: Vec3; depth: number } };
export type PropTri = { p: [Vec3, Vec3, Vec3]; n: [Vec3, Vec3, Vec3]; color: string; mat: MaterialId; part: number };
export type PropGeometry = { prims: PropPrim[]; tris: PropTri[]; billboard: boolean };

// ---------- Utilidades ----------
const V = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const add = (a: Vec3, b: Vec3) => V(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a: Vec3, b: Vec3) => V(a.x - b.x, a.y - b.y, a.z - b.z);
const mulV = (a: Vec3, k: number) => V(a.x * k, a.y * k, a.z * k);
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const norm = (a: Vec3) => mulV(a, 1 / (len(a) || 1));
const cross = (a: Vec3, b: Vec3) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
/** Generador pseudoaleatorio determinista (misma semilla = misma forma). */
const rng = (seed: number) => { let s = (seed * 2654435761) % 2147483647 || 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

type Out = { prims: PropPrim[]; tris: PropTri[] };

/** Triángulo con normal plana (facetas); la normal apunta hacia fuera según el orden de los vértices. */
function flatTri(o: Out, a: Vec3, b: Vec3, c: Vec3, color: string, mat: MaterialId, part: number, outward?: Vec3) {
  let n = norm(cross(sub(b, a), sub(c, a)));
  if (outward) { const m = mulV(add(add(a, b), c), 1 / 3); if ((n.x * (m.x - outward.x) + n.y * (m.y - outward.y) + n.z * (m.z - outward.z)) < 0) n = mulV(n, -1); }
  o.tris.push({ p: [a, b, c], n: [n, n, n], color, mat, part });
}

/**
 * Superficie de revolución alrededor del eje vertical. `profile`: puntos (radio, altura hacia arriba) recorridos de
 * forma que la superficie quede a la izquierda (de abajo afuera, subiendo por fuera, y bajando por dentro si es hueco).
 */
function lathe(o: Out, profile: [number, number][], color: string, mat: MaterialId, part: number, seg = 18) {
  const P = profile.map(([r, h]) => ({ r, h }));
  // Normal de cada tramo del perfil, en el plano (radio, altura).
  const segN = P.slice(0, -1).map((p, i) => { const q = P[i + 1]; const dr = q.r - p.r, dh = q.h - p.h; const l = Math.hypot(dr, dh) || 1; return { nr: dh / l, nh: -dr / l }; });
  // Normales suaves salvo en esquinas marcadas (más de ~50°).
  const vN = (i: number, side: number) => {
    const a = segN[Math.max(0, Math.min(segN.length - 1, i - 1))], b = segN[Math.max(0, Math.min(segN.length - 1, i))];
    const sharp = a.nr * b.nr + a.nh * b.nh < 0.64;
    const m = sharp ? (side < 0 ? a : b) : { nr: a.nr + b.nr, nh: a.nh + b.nh };
    const l = Math.hypot(m.nr, m.nh) || 1;
    return { nr: m.nr / l, nh: m.nh / l };
  };
  const pt = (r: number, h: number, th: number) => V(r * Math.cos(th), -h, r * Math.sin(th));
  const nv = (n: { nr: number; nh: number }, th: number) => V(n.nr * Math.cos(th), -n.nh, n.nr * Math.sin(th));
  for (let i = 0; i < P.length - 1; i++) {
    const n0 = vN(i, 1), n1 = vN(i + 1, -1);
    for (let k = 0; k < seg; k++) {
      const t0 = (k / seg) * Math.PI * 2, t1 = ((k + 1) / seg) * Math.PI * 2;
      const a = pt(P[i].r, P[i].h, t0), b = pt(P[i].r, P[i].h, t1), c = pt(P[i + 1].r, P[i + 1].h, t1), d = pt(P[i + 1].r, P[i + 1].h, t0);
      const na = nv(n0, t0), nb = nv(n0, t1), nc = nv(n1, t1), nd = nv(n1, t0);
      if (P[i].r > 1e-4) o.tris.push({ p: [a, b, c], n: [na, nb, nc], color, mat, part });
      if (P[i + 1].r > 1e-4) o.tris.push({ p: [a, c, d], n: [na, nc, nd], color, mat, part });
    }
  }
}

/** Icosfera deformada con ruido (rocas), con facetas planas. */
function rock(o: Out, seed: number, sub2: number, rough: number, sx: number, sy: number, sz: number, color: string, mat: MaterialId, part: number, moss?: string) {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts: Vec3[] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(([x, y, z]) => norm(V(x, y, z)));
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < sub2; s++) {
    const cache = new Map<string, number>();
    const midp = (a: number, b: number) => {
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      let i = cache.get(k);
      if (i === undefined) { i = verts.length; verts.push(norm(mulV(add(verts[a], verts[b]), 0.5))); cache.set(k, i); }
      return i;
    };
    faces = faces.flatMap(([a, b, c]) => { const ab = midp(a, b), bc = midp(b, c), ca = midp(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
  }
  const r = rng(seed);
  // Ruido suave: suma de "bultos" aleatorios.
  const bumps = Array.from({ length: 7 }, () => ({ d: norm(V(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1)), k: (r() * 2 - 1) * rough }));
  verts = verts.map((v) => {
    let m = 1;
    for (const b of bumps) m += b.k * Math.max(0, v.x * b.d.x + v.y * b.d.y + v.z * b.d.z) ** 2;
    return V(v.x * sx * m, v.y * sy * m, v.z * sz * m);
  });
  // Apoyada en el suelo (y = 0 es la base; y negativa hacia arriba).
  const maxY = Math.max(...verts.map((v) => v.y));
  verts = verts.map((v) => V(v.x, v.y - maxY, v.z));
  const c = mulV(verts.reduce((acc, v) => add(acc, v), V(0, 0, 0)), 1 / verts.length);
  for (const [a, b, cc] of faces) {
    const A = verts[a], Bv = verts[b], C = verts[cc];
    // Musgo en las caras que miran hacia arriba (normal hacia fuera con y negativa).
    let n = norm(cross(sub(Bv, A), sub(C, A)));
    const m = mulV(add(add(A, Bv), C), 1 / 3);
    if (n.x * (m.x - c.x) + n.y * (m.y - c.y) + n.z * (m.z - c.z) < 0) n = mulV(n, -1);
    const mossy = !!moss && -n.y > 0.72;
    flatTri(o, A, Bv, C, mossy ? moss! : color, mat, mossy ? part + 1 : part, c);
  }
}

// ---------- Construcción ----------
/**
 * up: dirección "arriba" (contra la gravedad efectiva) en coordenadas locales del recipiente; la superficie del
 * líquido es perpendicular a ella. Sin ella, el recipiente se considera derecho.
 */
export function buildProp(id: PropId, s: PropSettings, anim?: PropAnim, up?: Vec3, waves?: Waves): PropGeometry {
  const o: Out = { prims: [], tris: [] };
  const a = anim ?? restAnim();
  const c1 = s.color, c2 = s.color2;
  const liq: MaterialId = s.glow ? "luz" : "plastico";
  /** Líquido del recipiente, horizontal respecto a la gravedad y con su volumen. */
  const fluid = (mat: MaterialId = liq) => {
    for (const t of liquidMesh(vesselProfile(id), up ?? V(0, -1, 0), s.fill, 20, waves)) o.tris.push({ p: t.p, n: t.n, color: c2, mat, part: 2 });
  };
  switch (id) {
    case "vaso": {
      lathe(o, [[0, 0], [0.22, 0], [0.235, 0.012], [0.285, 0.72], [0.262, 0.72], [0.26, 0.7], [0.205, 0.06], [0, 0.06]], c1, "cristal", 1);
      fluid();
      break;
    }
    case "copa": {
      lathe(o, [[0, 0], [0.22, 0], [0.22, 0.02], [0.05, 0.04], [0.032, 0.1], [0.032, 0.36], [0.12, 0.42], [0.235, 0.53], [0.27, 0.7], [0.255, 0.87], [0.235, 0.87],
        [0.235, 0.86], [0.24, 0.7], [0.2, 0.55], [0.1, 0.46], [0, 0.44]], c1, "cristal", 1);
      fluid();
      break;
    }
    case "botella": {
      // Cuello abierto por arriba (el tapón, si lo lleva, lo cierra).
      lathe(o, [[0, 0], [0.18, 0], [0.21, 0.03], [0.21, 0.52], [0.17, 0.62], [0.08, 0.71], [0.065, 0.79], [0.065, 0.93], [0.08, 0.95], [0.08, 0.97], [0.05, 0.97], [0.048, 0.9]], c1, "cristal", 1);
      fluid();
      if (s.cork) lathe(o, [[0, 0.93], [0.058, 0.93], [0.06, 1.03], [0.05, 1.05], [0, 1.05]], "#a0703a", "mate", 3, 10);
      break;
    }
    case "jarron": {
      lathe(o, [[0, 0], [0.15, 0], [0.18, 0.03], [0.29, 0.22], [0.31, 0.38], [0.24, 0.56], [0.13, 0.72], [0.12, 0.82], [0.17, 0.92], [0.19, 0.95], [0.165, 0.95], [0.1, 0.84], [0.1, 0.74], [0, 0.7]], c1, "plastico", 1, 20);
      // Franja decorativa
      lathe(o, [[0.305, 0.3], [0.318, 0.33], [0.318, 0.4], [0.3, 0.44]], c2, "plastico", 2, 20);
      break;
    }
    case "jarra": {
      lathe(o, [[0, 0], [0.23, 0], [0.245, 0.015], [0.245, 0.58], [0.215, 0.58], [0.215, 0.06], [0, 0.06]], c1, "plastico", 1, 20);
      fluid("plastico");
      // Asa: medio aro de cápsulas en el lado derecho.
      const pts = Array.from({ length: 7 }, (_, i) => { const a = -Math.PI / 2 + (Math.PI * i) / 6; return V(0.24 + Math.cos(a) * 0.14, -(0.31 + Math.sin(a) * 0.17), 0); });
      for (let i = 0; i < pts.length - 1; i++) o.prims.push({ a: pts[i], b: pts[i + 1], r0: 0.035, r1: 0.035, color: c1, mat: "plastico", part: 3 });
      break;
    }
    case "pocion": {
      lathe(o, [[0, 0], [0.12, 0.005], [0.25, 0.09], [0.305, 0.25], [0.265, 0.43], [0.125, 0.53], [0.072, 0.57], [0.072, 0.7], [0.088, 0.72], [0.088, 0.74], [0.056, 0.74], [0.054, 0.68]], c1, "cristal", 1);
      fluid();
      if (s.cork) lathe(o, [[0, 0.7], [0.062, 0.7], [0.07, 0.79], [0.055, 0.82], [0, 0.82]], "#a0703a", "mate", 3, 10);
      break;
    }
    case "frasco": {
      lathe(o, [[0, 0], [0.07, 0.005], [0.12, 0.06], [0.12, 0.76], [0.14, 0.78], [0.14, 0.8], [0.104, 0.8], [0.102, 0.74]], c1, "cristal", 1, 14);
      fluid();
      if (s.cork) lathe(o, [[0, 0.76], [0.105, 0.76], [0.112, 0.88], [0.095, 0.9], [0, 0.9]], "#a0703a", "mate", 3, 10);
      break;
    }
    case "burbuja": {
      // Pompa elástica: al moverla se estira y se aplasta alternativamente (muelle amortiguado) en la dirección
      // del movimiento, conservando más o menos su volumen. Los brillos se añaden al pasar a la vista.
      const R = 0.46, c = V(0, -0.5, 0), w = Math.max(-0.35, Math.min(0.35, a.wobble.s));
      let d = norm(V(a.wobble.dx, a.wobble.dy, 0));
      if (!len(V(a.wobble.dx, a.wobble.dy, 0))) d = V(1, 0, 0);
      if (w < 0) d = V(-d.y, d.x, 0); // aplastada: se estira en la dirección perpendicular
      const k = Math.abs(w), rr = R / (1 + k * 0.55);
      o.prims.push({ a: add(c, mulV(d, -k * R)), b: add(c, mulV(d, k * R)), r0: rr, r1: rr, color: c1, mat: "cristal", part: 1 });
      break;
    }
    case "piedra":
      rock(o, s.seed, 2, 0.35, 0.5, 0.3, 0.42, c1, "mate", 1);
      break;
    case "roca":
      rock(o, s.seed + 17, 1, 0.9, 0.48, 0.42, 0.44, c1, "mate", 1, c2);
      break;
    case "diamante": {
      // Talla brillante: mesa octogonal, corona y pabellón acabado en punta (abajo).
      const n = 8, gR = 0.42, gH = 0.36, tR = 0.24, tH = 0.52;
      const mat: MaterialId = s.glow ? "luz" : "plastico";
      const ring = (r: number, h: number, off: number) => Array.from({ length: n }, (_, i) => { const a = ((i + off) / n) * Math.PI * 2; return V(r * Math.cos(a), -h, r * Math.sin(a)); });
      const table = ring(tR, tH, 0.5), girdle = ring(gR, gH, 0), tip = V(0, 0, 0), center = V(0, -gH, 0);
      const tc = V(0, -tH, 0);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        flatTri(o, tc, table[i], table[j], c1, mat, 1, center);
        flatTri(o, table[i], girdle[j], table[j], c1, mat, 1, center);
        flatTri(o, table[i], girdle[i], girdle[j], c1, mat, 1, center);
        flatTri(o, girdle[i], tip, girdle[j], c1, mat, 1, center);
      }
      break;
    }
    case "cuarzo": {
      // Varios prismas hexagonales con punta, saliendo de una base de roca.
      const r = rng(s.seed + 5);
      rock(o, s.seed + 3, 1, 0.5, 0.36, 0.14, 0.3, c2, "mate", 5);
      const mat: MaterialId = s.glow ? "luz" : "plastico";
      const crystals = [{ tilt: 0, yaw: 0, h: 0.85, w: 0.11 }, { tilt: 0.45, yaw: 0.6, h: 0.6, w: 0.085 }, { tilt: 0.55, yaw: 3.1, h: 0.55, w: 0.08 }, { tilt: 0.35, yaw: 4.6, h: 0.45, w: 0.07 }];
      crystals.forEach((cr, k) => {
        const tilt = cr.tilt + (r() - 0.5) * 0.15, yaw = cr.yaw + (r() - 0.5) * 0.6, h = cr.h * (0.85 + r() * 0.3);
        const axis = V(Math.sin(tilt) * Math.cos(yaw), -Math.cos(tilt), Math.sin(tilt) * Math.sin(yaw));
        const u = norm(cross(axis, V(0, 0, 1))), v = cross(axis, u);
        const base = V(0, -0.08, 0);
        const hex = (d: number, w: number) => Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2; return add(add(base, mulV(axis, d)), add(mulV(u, Math.cos(a) * w), mulV(v, Math.sin(a) * w))); });
        const lo = hex(0, cr.w), hi = hex(h * 0.78, cr.w), tipP = add(base, mulV(axis, h));
        const cc = add(base, mulV(axis, h * 0.5));
        for (let i = 0; i < 6; i++) {
          const j = (i + 1) % 6;
          flatTri(o, lo[i], lo[j], hi[j], c1, mat, 10 + k, cc);
          flatTri(o, lo[i], hi[j], hi[i], c1, mat, 10 + k, cc);
          flatTri(o, hi[i], hi[j], tipP, c1, mat, 10 + k, cc);
        }
      });
      break;
    }
    case "moneda": {
      // Disco de pie, de cara a la cámara, con canto, reborde y una estrella en relieve en cada cara.
      const R = 0.4, T = 0.035, C = V(0, -R, 0), n = 24;
      const pt = (r: number, i: number, z: number) => { const a = (i / n) * Math.PI * 2; return V(C.x + r * Math.cos(a), C.y + r * Math.sin(a), z); };
      for (let i = 0; i < n; i++) {
        const j = i + 1;
        for (const z of [-T, T]) flatTri(o, V(C.x, C.y, z), pt(R * 0.96, i, z), pt(R * 0.96, j, z), c1, "metal", 1, V(C.x, C.y, 0));
        // Canto (normales suaves hacia fuera) con un pequeño bisel.
        const a0 = (i / n) * Math.PI * 2, a1 = (j / n) * Math.PI * 2;
        const nA = V(Math.cos(a0), Math.sin(a0), 0), nB = V(Math.cos(a1), Math.sin(a1), 0);
        const q = [pt(R, i, -T * 0.6), pt(R, j, -T * 0.6), pt(R, j, T * 0.6), pt(R, i, T * 0.6)];
        o.tris.push({ p: [q[0], q[1], q[2]], n: [nA, nB, nB], color: c2, mat: "metal", part: 2 });
        o.tris.push({ p: [q[0], q[2], q[3]], n: [nA, nB, nA], color: c2, mat: "metal", part: 2 });
        for (const z of [-1, 1]) {
          flatTri(o, pt(R * 0.96, i, z * T), pt(R, i, z * T * 0.6), pt(R, j, z * T * 0.6), c2, "metal", 2, V(C.x, C.y, 0));
          flatTri(o, pt(R * 0.96, i, z * T), pt(R, j, z * T * 0.6), pt(R * 0.96, j, z * T), c2, "metal", 2, V(C.x, C.y, 0));
        }
      }
      for (const z of [-1, 1]) {
        // Reborde interior y estrella de cinco puntas en relieve.
        for (let i = 0; i < 20; i++) {
          const a0 = (i / 20) * Math.PI * 2, a1 = ((i + 1) / 20) * Math.PI * 2;
          o.prims.push({ a: V(C.x + Math.cos(a0) * R * 0.8, C.y + Math.sin(a0) * R * 0.8, z * T), b: V(C.x + Math.cos(a1) * R * 0.8, C.y + Math.sin(a1) * R * 0.8, z * T), r0: 0.016, r1: 0.016, color: c2, mat: "metal", part: 3 });
        }
        const star = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i / 10) * Math.PI * 2; const rr = i % 2 ? R * 0.22 : R * 0.52; return V(C.x + Math.cos(a) * rr, C.y + Math.sin(a) * rr, z * (T + 0.022)); });
        const sc = V(C.x, C.y, z * (T + 0.034));
        for (let i = 0; i < 10; i++) flatTri(o, sc, star[i], star[(i + 1) % 10], c2, "metal", 4, V(C.x, C.y, 0));
      }
      break;
    }
    case "carta": {
      // Naipe de pie: anverso blanco con corazones, reverso de color con un marco claro.
      const W = 0.25, Hh = 0.36, C = V(0, -0.37, 0), rC = 0.035, T = 0.006;
      const outline = (w: number, h: number, rc: number) => {
        const pts: Vec3[] = [];
        const corners = [[w - rc, -h + rc, -Math.PI / 2], [w - rc, h - rc, 0], [-w + rc, h - rc, Math.PI / 2], [-w + rc, -h + rc, Math.PI]] as const;
        for (const [cx, cy, a0] of corners) for (let k = 0; k <= 3; k++) { const a = a0 + (k / 3) * (Math.PI / 2); pts.push(V(C.x + cx + Math.cos(a) * rc, C.y + cy + Math.sin(a) * rc, 0)); }
        return pts;
      };
      const fan = (pts: Vec3[], z: number, color: string, part: number, mat: MaterialId = "mate") => {
        const avg = mulV(pts.reduce((a, p) => add(a, p), V(0, 0, 0)), 1 / pts.length);
        const cc = V(avg.x, avg.y, z);
        const nz = V(0, 0, z <= 0 ? -1 : 1);
        for (let i = 0; i < pts.length; i++) {
          const a = V(pts[i].x, pts[i].y, z), b = V(pts[(i + 1) % pts.length].x, pts[(i + 1) % pts.length].y, z);
          o.tris.push({ p: [cc, a, b], n: [nz, nz, nz], color, mat, part });
        }
      };
      fan(outline(W, Hh, rC), -T, "#f6f3ea", 1);
      fan(outline(W, Hh, rC), T, c2, 2);
      fan(outline(W * 0.82, Hh * 0.87, rC * 0.6), T + 0.003, "#e9e2cf", 3);
      fan(outline(W * 0.74, Hh * 0.81, rC * 0.5), T + 0.005, c2, 4);
      // Corazones (anverso)
      const heart = (cx: number, cy: number, k: number) => Array.from({ length: 24 }, (_, i) => {
        const t = (i / 24) * Math.PI * 2;
        const x = 16 * Math.sin(t) ** 3, y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        return V(C.x + cx + x * k, C.y + cy - y * k, 0);
      });
      fan(heart(0, 0, 0.0072), -T - 0.004, c1, 5);
      fan(heart(-W * 0.68, -Hh * 0.72, 0.0026), -T - 0.004, c1, 6);
      fan(heart(W * 0.68, Hh * 0.72, 0.0026), -T - 0.004, c1, 7);
      break;
    }
    case "llama": {
      // Llama: una columna de gas caliente que sube. Su eje es una curva de la base a la punta que:
      // - se inclina al contrario del movimiento (inercia), y se estira o encoge con la velocidad vertical;
      // - ondula con turbulencia (ondas que suben por la llama) y parpadea en altura;
      // - suelta pequeñas lenguas que se desprenden por arriba y se apagan.
      // Capas de luz: exterior (naranja) e interior (amarilla) por delante; el núcleo blanco lo pone el material Luz.
      const r = rng(s.seed);
      const ph = [r() * 6.28, r() * 6.28, r() * 6.28, r() * 6.28];
      const t = a.t, L = a.lean;
      const flick = 1 + 0.07 * Math.sin(t * 13 + ph[0]) + 0.05 * Math.sin(t * 23 + ph[1]) + 0.03 * Math.sin(t * 37);
      const H = Math.max(0.55, (1 - 0.45 * Math.max(-0.6, Math.min(0.6, L.y))) * (1 + a.stretch * 0.35) * flick);
      const base = V(0, -0.22, 0);
      const N = 7;
      /** Punto del eje a la altura relativa u (0 base, 1 punta). */
      const spine = (u: number, k: number, zz: number) => {
        const turb = (0.07 * Math.sin(t * 7.5 - u * 6 + ph[2]) + 0.035 * Math.sin(t * 15 - u * 11 + ph[3])) * u ** 1.3 * k;
        const x = L.x * H * u ** 1.7 * 0.9 + turb + (r0Sway - 0.5) * 0.12 * u * u;
        return V(x, base.y - (H * k - 0.22) * u, zz);
      };
      const r0Sway = r();
      const layer = (k: number, rad: number, zz: number, color: string, part: number) => {
        o.prims.push({ a: V(0, base.y + 0.02, zz), b: V(0, base.y + 0.02, zz), r0: rad, r1: rad, color, mat: "luz", part });
        for (let i = 0; i < N; i++) {
          const u0 = i / N, u1 = (i + 1) / N;
          const w = (u: number) => rad * 0.92 * (1 - u) ** 0.85 + 0.012;
          o.prims.push({ a: spine(u0, k, zz), b: spine(u1, k, zz), r0: w(u0), r1: w(u1), color, mat: "luz", part });
        }
      };
      layer(1, 0.24, 0, c1, 1);
      // Lenguas laterales: nacen a un tercio de altura y se mecen a su ritmo.
      for (const side of [-1, 1]) {
        const p0 = spine(0.18, 1, 0.01);
        const len2 = (0.32 + r() * 0.12) * H * (1 + 0.25 * Math.sin(t * 9 + side * 2 + ph[1]));
        const lean2 = L.x * 0.6 + side * 0.22 + 0.06 * Math.sin(t * 11 + side + ph[0]);
        const p1 = V(p0.x + side * 0.1 + lean2 * len2 * 0.5, p0.y - len2 * 0.55, 0.01);
        const p2 = V(p1.x + lean2 * len2 * 0.4, p1.y - len2 * 0.45, 0.01);
        o.prims.push({ a: V(p0.x + side * 0.06, p0.y, 0.01), b: p1, r0: 0.11, r1: 0.06, color: c1, mat: "luz", part: 1 });
        o.prims.push({ a: p1, b: p2, r0: 0.06, r1: 0.012, color: c1, mat: "luz", part: 1 });
      }
      layer(0.62, 0.155, -0.3, c2, 2);
      // Llamitas que se desprenden por arriba (solo cuando está animada).
      if (t > 0) for (let k = 0; k < 2; k++) {
        const f = (t * (1.7 + k * 0.4) + ph[k] / 6.28) % 1;
        const tip = spine(1, 1, 0);
        const pc = V(tip.x + L.x * f * 0.35 + 0.05 * Math.sin(t * 6 + k * 3), tip.y - 0.05 - f * 0.32 * H, 0);
        const rad = 0.055 * (1 - f) * (1 - f);
        if (rad > 0.006) o.prims.push({ a: pc, b: pc, r0: rad, r1: rad, color: c1, mat: "luz", part: 3 });
      }
      break;
    }
    case "rayo": {
      // Rayo ramificado. Animado, se redibuja varias veces por segundo (cada descarga es distinta)
      // y su grosor parpadea, como un relámpago real.
      const frame = Math.floor(a.t * 14);
      const r = rng(s.seed + frame * 7919);
      const pulse = a.t > 0 ? 0.75 + 0.5 * Math.abs(Math.sin(a.t * 31)) : 1;
      const main: Vec3[] = [V(0, -1, 0)];
      const steps = 9;
      for (let i = 1; i <= steps; i++) main.push(V((r() - 0.5) * 0.32 * (i < steps ? 1 : 0.4) + a.lean.x * 0.25 * (i / steps), -1 + i / steps, 0));
      for (let i = 0; i < steps; i++) o.prims.push({ a: main[i], b: main[i + 1], r0: 0.035 * pulse * (1 - i / (steps * 1.6)), r1: 0.035 * pulse * (1 - (i + 1) / (steps * 1.6)), color: c1, mat: "luz", part: 1 });
      const branches = 2 + Math.floor(r() * 2);
      for (let k = 0; k < branches; k++) {
        let p = main[2 + Math.floor(r() * 5)];
        const dir = r() < 0.5 ? -1 : 1;
        const n = 2 + Math.floor(r() * 3);
        for (let i = 0; i < n; i++) {
          const q = V(p.x + dir * (0.06 + r() * 0.1), p.y + 0.06 + r() * 0.09, 0);
          o.prims.push({ a: p, b: q, r0: 0.026 * pulse * (1 - i / (n + 1)), r1: 0.026 * pulse * (1 - (i + 1) / (n + 1)), color: c2, mat: "luz", part: 2 });
          p = q;
        }
      }
      break;
    }
  }
  return { ...o, billboard: !!PROP_BY_ID[id].billboard };
}

/** Escala (px por unidad) de un objeto en el marco. */
export const propScale = (resolution: number, s: PropSettings) => resolution * 0.72 * s.size;
/** Altura del objeto (unidades) para colocarlo con la base en el suelo. */
export function defaultPropPlacement(resolution: number) {
  return { x: resolution / 2, y: resolution * 0.9, z: 0, yaw: 0, pitch: 0, rotation: 0 };
}
