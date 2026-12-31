// Líquido dentro de un recipiente con forma de revolución.
// - La superficie es un plano perpendicular a "arriba" (U, en coordenadas locales del recipiente): si el recipiente
//   se inclina, el líquido sigue horizontal. Con el oleaje, U se inclina según la aceleración (gravedad efectiva).
// - El volumen se conserva: el nivel L (altura a lo largo de U) se busca para que el volumen bajo el plano sea el
//   del líquido. El volumen se integra por rodajas: cada rodaja es un disco cortado por una recta.
// - Si el recipiente está abierto y el plano supera el punto más bajo del borde, el exceso se derrama.
// Coordenadas locales como en props.ts: y hacia abajo, h = altura hacia arriba (p = (x, -h, z)).

import type { Vec3 } from "./model";

/** Perfil interior: (radio, altura) desde el centro del fondo hasta el borde (o hasta el cuello, si tiene tapón). */
export type Profile = [number, number][];

export const VESSELS: Record<string, { inner: Profile; corked: boolean }> = {
  vaso: { inner: [[0, 0.06], [0.205, 0.06], [0.26, 0.7]], corked: false },
  copa: { inner: [[0, 0.44], [0.1, 0.46], [0.2, 0.55], [0.24, 0.7], [0.235, 0.86]], corked: false },
  botella: { inner: [[0, 0.04], [0.19, 0.04], [0.19, 0.5], [0.15, 0.6], [0.06, 0.7], [0.045, 0.92]], corked: true },
  jarra: { inner: [[0, 0.06], [0.215, 0.06], [0.215, 0.58]], corked: false },
  pocion: { inner: [[0, 0.03], [0.1, 0.03], [0.23, 0.1], [0.28, 0.25], [0.24, 0.41], [0.11, 0.5], [0.055, 0.55], [0.05, 0.7]], corked: true },
  frasco: { inner: [[0, 0.03], [0.07, 0.03], [0.1, 0.08], [0.1, 0.76]], corked: true },
};

/** Perfil que ocupa el líquido: algo por dentro de la pared de cristal. Todo el cálculo usa este perfil. */
export const vesselProfile = (id: string): Profile => VESSELS[id].inner.map(([r, h]) => [r * 0.94, h]);

/** Radio del interior a la altura h. */
function radiusAt(p: Profile, h: number) {
  if (h < p[0][1] || h > p[p.length - 1][1]) return 0;
  for (let i = p.length - 1; i > 0; i--) {
    const [r0, h0] = p[i - 1], [r1, h1] = p[i];
    if (h >= h0 && h <= h1) return h1 - h0 < 1e-9 ? r1 : r0 + ((r1 - r0) * (h - h0)) / (h1 - h0);
  }
  return p[0][0];
}

/** Área de la parte de un disco de radio r con u ≤ c (u: distancia con signo a lo largo de una dirección). */
function discBelow(r: number, c: number) {
  if (r <= 0) return 0;
  if (c >= r) return Math.PI * r * r;
  if (c <= -r) return 0;
  return Math.PI * r * r - (r * r * Math.acos(c / r) - c * Math.sqrt(r * r - c * c));
}

const SLICES = 48;

/** Volumen bajo el plano U·p ≤ L dentro del recipiente. */
export function volumeBelow(prof: Profile, U: Vec3, L: number) {
  const h0 = prof[0][1], h1 = prof[prof.length - 1][1], dh = (h1 - h0) / SLICES;
  const m = Math.hypot(U.x, U.z);
  let v = 0;
  for (let i = 0; i < SLICES; i++) {
    const h = h0 + (i + 0.5) * dh, r = radiusAt(prof, h);
    // U·p = Ux·x + Uz·z − Uy·h ≤ L  ⇔  (Ux·x + Uz·z) ≤ L + Uy·h
    const rhs = L + U.y * h;
    // Recipiente casi recto: fracción de la rodaja bajo el nivel (continuo, sin escalones).
    v += (m < 1e-4 ? Math.PI * r * r * Math.max(0, Math.min(1, rhs / dh + 0.5)) : discBelow(r, rhs / m)) * dh;
  }
  return v;
}

export const fullVolume = (prof: Profile) => volumeBelow(prof, { x: 0, y: -1, z: 0 }, 1e3);

/** Altura extrema (a lo largo de U) del interior, para acotar la búsqueda del nivel. */
function rangeAlong(prof: Profile, U: Vec3) {
  const m = Math.hypot(U.x, U.z);
  let lo = Infinity, hi = -Infinity;
  for (const [r, h] of prof) { const c = -U.y * h; lo = Math.min(lo, c - r * m); hi = Math.max(hi, c + r * m); }
  return [lo, hi];
}

/** Nivel L con el que el líquido ocupa `vol`. */
export function levelFor(prof: Profile, U: Vec3, vol: number) {
  let [lo, hi] = rangeAlong(prof, U);
  for (let i = 0; i < 32; i++) { const mid = (lo + hi) / 2; if (volumeBelow(prof, U, mid) < vol) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/** Punto más bajo del borde (a lo largo de U) y su nivel; por ahí se derrama el líquido. */
export function lowestRim(prof: Profile, U: Vec3): { L: number; point: Vec3 } {
  const [r, h] = prof[prof.length - 1];
  const m = Math.hypot(U.x, U.z);
  const dir = m > 1e-6 ? { x: -U.x / m, z: -U.z / m } : { x: 1, z: 0 };
  return { L: -U.y * h - r * m, point: { x: dir.x * r / 0.94, y: -h, z: dir.z * r / 0.94 } };
}

/** Volumen máximo que cabe con esta inclinación (abierto: hasta el borde más bajo; con tapón: todo). */
export function capacity(prof: Profile, U: Vec3, open: boolean) {
  return open ? volumeBelow(prof, U, lowestRim(prof, U).L) : fullVolume(prof);
}

export type LiquidTri = { p: [Vec3, Vec3, Vec3]; n: [Vec3, Vec3, Vec3] };

// ---------- Ondas ----------
// Además de la inclinación (U), la superficie se deforma con algunos modos propios de un recipiente cilíndrico
// (funciones de Bessel con pendiente nula en la pared, de media cero: no cambian el volumen) y unas ondulaciones
// pequeñas que viajan. Las amplitudes van en fracciones del radio de la superficie.

/** Estado de las ondas para dibujar. M: giro local → mundo del recipiente (los modos van en direcciones del mundo). */
export type Waves = {
  M: number[];
  ring: number; // modo axial (centro arriba, borde abajo)
  b: { x: number; z: number }; // segundo modo de vaivén (m = 1)
  q: { c: number; s: number }; // modo en silla (m = 2)
  ripple: number; // ondulaciones pequeñas
  t: number;
};

function besselJ(n: number, x: number) {
  let term = 1;
  for (let i = 1; i <= n; i++) term *= x / 2 / i;
  let s = 0;
  for (let k = 0; k < 30; k++) { s += term; term *= -(x * x) / 4 / ((k + 1) * (k + 1 + n)); }
  return s;
}
const TAB = 64;
const table = (n: number, k: number) => {
  const t = Array.from({ length: TAB + 1 }, (_, i) => besselJ(n, (k * i) / TAB));
  const m = Math.max(...t.map(Math.abs));
  return t.map((v) => v / m);
};
const T0 = table(0, 3.8317), T1 = table(1, 5.3314), T2 = table(2, 3.0542);
const look = (t: number[], rho: number) => { const f = Math.min(1, rho) * TAB, i = Math.min(TAB - 1, Math.floor(f)), u = f - i; return t[i] * (1 - u) + t[i + 1] * u; };

/** Superficie del líquido: nivel del plano, centro y radio del corte, y elevación de las ondas en cada punto. */
export type Surface = { L: number; c: Vec3; R: number; eta: (p: Vec3) => number };

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

/** Perfil cerrado (fondo, pared y tapa en lo alto) en el plano (radio, altura). */
const closed = (prof: Profile): Profile => [...prof, [0, prof[prof.length - 1][1]]];

export function liquidSurface(prof: Profile, U: Vec3, fill: number, w?: Waves): Surface | null {
  const vol = fill * fullVolume(prof);
  if (vol <= 1e-6) return null;
  const L = levelFor(prof, U, vol);
  // Corte del plano con la pared, por meridianos: centro y tamaño de la superficie.
  const P = closed(prof);
  const pts: Vec3[] = [];
  for (let k = 0; k < 24; k++) {
    const th = (k / 24) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
    for (let i = 0; i < P.length - 1; i++) {
      const A = { x: P[i][0] * cs, y: -P[i][1], z: P[i][0] * sn }, B = { x: P[i + 1][0] * cs, y: -P[i + 1][1], z: P[i + 1][0] * sn };
      const fa = dot(U, A) - L, fb = dot(U, B) - L;
      if ((fa <= 0) !== (fb <= 0)) { const t = fa / (fa - fb); pts.push({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t, z: A.z + (B.z - A.z) * t }); }
    }
  }
  if (!pts.length) return { L, c: { x: 0, y: 0, z: 0 }, R: 0, eta: () => 0 };
  const c = pts.reduce((s, p) => ({ x: s.x + p.x / pts.length, y: s.y + p.y / pts.length, z: s.z + p.z / pts.length }), { x: 0, y: 0, z: 0 });
  const R = Math.max(1e-3, ...pts.map((p) => Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z)));
  if (!w) return { L, c, R, eta: () => 0 };
  const M = w.M;
  const eta = (p: Vec3) => {
    const dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
    // Posición horizontal en el mundo respecto al centro, en radios.
    const X = (M[0] * dx + M[1] * dy + M[2] * dz) / R, Z = (M[6] * dx + M[7] * dy + M[8] * dz) / R;
    const r = Math.hypot(X, Z), cs = r > 1e-6 ? X / r : 1, sn = r > 1e-6 ? Z / r : 0;
    const rip = (Math.sin(9.3 * X + 4.1 * Z - 7.4 * w.t) + Math.sin(-5.2 * X + 10.1 * Z - 8.3 * w.t + 1.3) + Math.sin(-8.1 * X - 6.7 * Z - 6.2 * w.t + 2.7)) / 3;
    return R * (w.ring * look(T0, r) + (w.b.x * cs + w.b.z * sn) * look(T1, r) + (w.q.c * (cs * cs - sn * sn) + w.q.s * 2 * cs * sn) * look(T2, r) + w.ripple * rip);
  };
  return { L, c, R, eta };
}

/**
 * Cuánto sobresale la superficie (con las ondas) por encima del borde más bajo. Positivo: la cresta rebosa y se
 * derrama aunque el nivel medio esté por debajo del borde.
 */
export function rimCrest(prof: Profile, U: Vec3, fill: number, w: Waves) {
  const s = liquidSurface(prof, U, fill, w);
  if (!s || s.R <= 1e-3) return { excess: 0, R: 0 };
  const rim = lowestRim(prof, U);
  const p = { x: rim.point.x * 0.94, y: rim.point.y, z: rim.point.z * 0.94 };
  return { excess: s.L + s.eta(p) - rim.L, R: s.R };
}

/**
 * Malla del líquido: el interior (paredes y fondo, con tapa en el cuello) recortado por la superficie, más la propia
 * superficie (el corte), en abanico desde su centro y subdividida en anillos para que se vean las ondas.
 */
export function liquidMesh(prof: Profile, U: Vec3, fill: number, seg = 20, w?: Waves): LiquidTri[] {
  const surf = liquidSurface(prof, U, fill, w);
  if (!surf) return [];
  const { L, eta } = surf;
  const out: LiquidTri[] = [];
  const P = closed(prof);
  const segN = P.slice(0, -1).map((p, i) => { const q = P[i + 1]; const dr = q[0] - p[0], dh = q[1] - p[1]; const l = Math.hypot(dr, dh) || 1; return [dh / l, -dr / l]; });
  const pt = (r: number, h: number, th: number): Vec3 => ({ x: r * Math.cos(th), y: -h, z: r * Math.sin(th) });
  const nv = (n: number[], th: number): Vec3 => ({ x: n[0] * Math.cos(th), y: -n[1], z: n[0] * Math.sin(th) });
  const f = (p: Vec3) => dot(U, p) - L - eta(p);
  const cutPts: [Vec3, Vec3][] = [];
  const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
  const nrm = (v: Vec3) => { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };
  /** Recorta un triángulo por la superficie y guarda el tramo de corte. */
  const clip = (V: Vec3[], N: Vec3[]) => {
    const poly: { p: Vec3; n: Vec3 }[] = [];
    const onPlane: Vec3[] = [];
    const F = V.map(f);
    for (let i = 0; i < 3; i++) {
      const a = V[i], b = V[(i + 1) % 3], fa = F[i], fb = F[(i + 1) % 3];
      if (fa <= 0) poly.push({ p: a, n: N[i] });
      if ((fa <= 0) !== (fb <= 0)) {
        const t = fa / (fa - fb), q = lerp(a, b, t);
        poly.push({ p: q, n: nrm(lerp(N[i], N[(i + 1) % 3], t)) });
        onPlane.push(q);
      }
    }
    for (let i = 1; i + 1 < poly.length; i++) out.push({ p: [poly[0].p, poly[i].p, poly[i + 1].p], n: [poly[0].n, poly[i].n, poly[i + 1].n] });
    if (onPlane.length === 2) cutPts.push([onPlane[0], onPlane[1]]);
  };
  for (let i = 0; i < P.length - 1; i++) {
    const n0 = segN[i];
    for (let k = 0; k < seg; k++) {
      const t0 = (k / seg) * Math.PI * 2, t1 = ((k + 1) / seg) * Math.PI * 2;
      const a = pt(P[i][0], P[i][1], t0), b = pt(P[i][0], P[i][1], t1), c = pt(P[i + 1][0], P[i + 1][1], t1), d = pt(P[i + 1][0], P[i + 1][1], t0);
      const na = nv(n0, t0), nb = nv(n0, t1);
      if (P[i][0] > 1e-5) clip([a, b, c], [na, nb, nb]);
      if (P[i + 1][0] > 1e-5) clip([a, c, d], [na, nb, na]);
    }
  }
  if (!cutPts.length) return out;
  // Superficie: puntos interiores llevados al plano y elevados por las ondas; normal según su pendiente.
  const all = cutPts.flat();
  const cen = all.reduce((s, p) => ({ x: s.x + p.x / all.length, y: s.y + p.y / all.length, z: s.z + p.z / all.length }), { x: 0, y: 0, z: 0 });
  const e1 = nrm(Math.abs(U.x) < 0.9 ? { x: 0, y: U.z, z: -U.y } : { x: -U.z, y: 0, z: U.x });
  const e1u = nrm({ x: e1.x - U.x * dot(U, e1), y: e1.y - U.y * dot(U, e1), z: e1.z - U.z * dot(U, e1) });
  const e2 = { x: U.y * e1u.z - U.z * e1u.y, y: U.z * e1u.x - U.x * e1u.z, z: U.x * e1u.y - U.y * e1u.x };
  const d = surf.R * 0.03;
  const at = (q: Vec3, k: number, e: Vec3) => ({ x: q.x + e.x * k, y: q.y + e.y * k, z: q.z + e.z * k });
  const onSurf = (q: Vec3) => { const k = eta(q) - (dot(U, q) - L); return at(q, k, U); };
  const normal = (q: Vec3): Vec3 => {
    if (!w) return U;
    const g1 = (eta(at(q, d, e1u)) - eta(at(q, -d, e1u))) / (2 * d), g2 = (eta(at(q, d, e2)) - eta(at(q, -d, e2))) / (2 * d);
    return nrm({ x: U.x - e1u.x * g1 - e2.x * g2, y: U.y - e1u.y * g1 - e2.y * g2, z: U.z - e1u.z * g1 - e2.z * g2 });
  };
  const RINGS = w ? 4 : 1;
  const c0 = onSurf(cen), n0 = normal(c0);
  const cache = new Map<Vec3, { p: Vec3; n: Vec3 }[]>();
  const ring = (a: Vec3) => {
    let r = cache.get(a);
    if (!r) {
      r = [{ p: c0, n: n0 }];
      for (let s = 1; s <= RINGS; s++) { const p = s === RINGS ? a : onSurf(lerp(cen, a, s / RINGS)); r.push({ p, n: normal(p) }); }
      cache.set(a, r);
    }
    return r;
  };
  for (const [a, b] of cutPts) {
    const A = ring(a), B = ring(b);
    out.push({ p: [A[0].p, A[1].p, B[1].p], n: [A[0].n, A[1].n, B[1].n] });
    for (let s = 1; s < RINGS; s++) {
      out.push({ p: [A[s].p, A[s + 1].p, B[s + 1].p], n: [A[s].n, A[s + 1].n, B[s + 1].n] });
      out.push({ p: [A[s].p, B[s + 1].p, B[s].p], n: [A[s].n, B[s + 1].n, B[s].n] });
    }
  }
  return out;
}
