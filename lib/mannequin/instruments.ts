// Instrumentos musicales del maniquí.
// - Los que se llevan puestos (guitarras, bajo, saxofón, tambor) van anclados al tronco; los de viento (trompeta,
//   flauta) a la boca; los de mano (micrófono, maracas, pandereta, baquetas, arco) a la mano.
// - Batería y teclado están en el suelo, delante del maniquí, orientados hacia donde mira.
// - Las formas planas o cilíndricas (cuerpos de guitarra y violín, tambores, platillos, teclado) son mallas de
//   triángulos; los detalles finos (mástiles, tubos, soportes) son cápsulas, como el resto del equipo.
// `instrumentAnchors` da dónde van las manos al tocar cada uno (lo usan las poses).

import { BONE_BY_ID, apply, type BoneId, type Skeleton, type Vec3 } from "./model";
import type { MaterialId } from "./render";

export type InstrumentId =
  | "guitarra" | "guitarra_electrica" | "bajo" | "violin" | "trompeta" | "saxofon" | "flauta"
  | "microfono" | "bateria" | "tambor" | "maracas" | "pandereta" | "teclado";

export const INSTRUMENTS: InstrumentId[] = [
  "guitarra", "guitarra_electrica", "bajo", "violin", "trompeta", "saxofon", "flauta",
  "microfono", "bateria", "tambor", "maracas", "pandereta", "teclado",
];
export const isInstrument = (id: string): id is InstrumentId => (INSTRUMENTS as string[]).includes(id);

/** Cápsula del instrumento (en el espacio del esqueleto). sub: 5-7, para los contornos interiores. */
export type InstPrim = { a: Vec3; b: Vec3; r0: number; r1: number; color: string | null; mat: MaterialId; sub: number };
export type InstTri = { p: [Vec3, Vec3, Vec3]; n: [Vec3, Vec3, Vec3]; color: string | null; mat: MaterialId; sub: number };

// ---------- Vectores ----------
const V = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const add = (a: Vec3, b: Vec3) => V(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a: Vec3, b: Vec3) => V(a.x - b.x, a.y - b.y, a.z - b.z);
const mulV = (a: Vec3, k: number) => V(a.x * k, a.y * k, a.z * k);
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const norm = (a: Vec3) => mulV(a, 1 / (len(a) || 1));
const cross = (a: Vec3, b: Vec3) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
/** p + v·k + … */
const comb = (p: Vec3, ...terms: [Vec3, number][]) => terms.reduce((acc, [v, k]) => add(acc, mulV(v, k)), p);
/** Componente de v perpendicular a n, normalizada. */
const perp = (v: Vec3, n: Vec3) => norm(sub(v, mulV(n, dot(v, n))));

/** Ejes y puntos del cuerpo que usan los instrumentos (en el espacio del esqueleto, unidades = sk.scale). */
function bodyKit(sk: Skeleton, worldUp: Vec3) {
  const B = (id: BoneId) => sk.bones[id];
  const boneLen = (id: BoneId) => len(sub(B(id).end, B(id).start));
  const axis = (id: BoneId) => (boneLen(id) > 1e-6 ? norm(sub(B(id).end, B(id).start)) : apply(B(id).frame, V(1, 0, 0)));
  const lat = (id: BoneId) => apply(B(id).frame, V(0, 1, 0)); // hacia la derecha del personaje
  const fwd = (id: BoneId) => mulV(apply(B(id).frame, V(0, 0, 1)), -1); // hacia delante
  const rAt = (id: BoneId, t: number) => B(id).r0 + (B(id).r1 - B(id).r0) * t;
  const at = (id: BoneId, t: number) => add(B(id).start, mulV(axis(id), boneLen(id) * t));
  /** Punto en la superficie delantera del tronco (hueso, posición, separación extra hacia delante). */
  const front = (id: BoneId, t: number, extra: number) => comb(at(id, t), [fwd(id), rAt(id, t) * (BONE_BY_ID[id].depth ?? 1) + extra]);
  const head = B("head"), hr = head.r0, hUp = axis("head"), hF = fwd("head");
  /** Boca: delante de la cabeza, algo por debajo de su centro. */
  const mouth = comb(head.end, [hUp, -1.62 * hr], [hF, 0.92 * hr]);
  // Suelo y orientación horizontal (para batería y teclado): mira hacia donde mira la cadera.
  const up = norm(worldUp);
  const Fh = perp(fwd("spine"), up), Rh = norm(cross(up, Fh));
  let floorH = Infinity;
  for (const id of ["footL", "footR", "shinL", "shinR"] as BoneId[]) for (const p of [B(id).start, B(id).end]) floorH = Math.min(floorH, dot(sub(p, sk.root), up) - B(id).r1);
  const floor = comb(sk.root, [up, floorH]);
  /** Punto del suelo: delante (f), a la derecha (r) y a una altura (h), en unidades. */
  const ground = (f: number, r: number, h: number, U: number) => comb(floor, [Fh, f * U], [Rh, r * U], [up, h * U]);
  /** Mano: centro del puño y dirección por el lado del pulgar (como en las armas). */
  const fist = (s: "L" | "R") => {
    const h = `hand${s}` as BoneId, Xh = axis(h), thumb = mulV(apply(B(h).frame, V(0, 0, 1)), -1);
    const t = (12 * Math.PI) / 180;
    return { G: at(h, 0.5), D: norm(comb(V(0, 0, 0), [thumb, Math.cos(t)], [Xh, Math.sin(t)])), palm: apply(B(h).frame, V(0, 1, 0)) };
  };
  return { B, axis, lat, fwd, rAt, at, front, mouth, hUp, hF, hR: lat("head"), up, Fh, Rh, ground, fist };
}

/** Marco de un instrumento plano: x a lo largo (hacia el mástil), z = cara delantera, y = el otro eje. */
type Plane = { o: Vec3; x: Vec3; y: Vec3; z: Vec3 };
const planeOf = (o: Vec3, x: Vec3, zHint: Vec3): Plane => {
  const X = norm(x), Z = perp(zHint, X);
  return { o, x: X, y: cross(Z, X), z: Z };
};
const onPlane = (P: Plane, x: number, y: number, z: number) => comb(P.o, [P.x, x], [P.y, y], [P.z, z]);

/** Silueta de guitarra (dos círculos unidos por la cintura), como función polar desde su centro. */
const guitarShape = (lower: number, upper: number, gap: number, waist: number) => (th: number) => {
  // Muestra la unión de los dos círculos sobre el rayo de ángulo th (desde el centro, en x = 0).
  const c1 = -gap / 2, c2 = gap / 2;
  const hit = (cx: number, r: number) => {
    const dx = Math.cos(th), dy = Math.sin(th);
    const b = -cx * dx, c = cx * cx - r * r, disc = b * b - c;
    return disc < 0 ? 0 : -b + Math.sqrt(disc);
  };
  const r = Math.max(hit(c1, lower), hit(c2, upper));
  // Cintura: algo hacia dentro a los lados del centro.
  return r * (1 - waist * Math.exp(-((Math.abs(Math.sin(th)) - 1) ** 2) * 18) * Math.max(0, 1 - Math.abs(Math.cos(th)) * 3));
};

export function buildInstrument(sk: Skeleton, id: InstrumentId, c1: string | null, c2: string | null, worldUp: Vec3 = V(0, -1, 0)) {
  const U = sk.scale, u = (k: number) => U * k;
  const k = bodyKit(sk, worldUp);
  const prims: InstPrim[] = [];
  const tris: InstTri[] = [];
  const cap = (a: Vec3, b: Vec3, r0: number, r1: number, color: string | null, mat: MaterialId = "plastico", sb = 5) =>
    prims.push({ a, b, r0: u(r0), r1: u(r1), color, mat, sub: sb });
  const tri = (a: Vec3, b: Vec3, c: Vec3, n: Vec3, color: string | null, mat: MaterialId, sb: number) => tris.push({ p: [a, b, c], n: [n, n, n], color, mat, sub: sb });

  /**
   * Pieza plana extruida: silueta (puntos en el plano, en sentido antihorario, visibles en abanico desde `c`),
   * grosor t (unidades) y cara delantera en z = z0 + t/2.
   */
  const slabPts = (P: Plane, pts: number[][], c: number[], t: number, front: string | null, side: string | null, mat: MaterialId, sb: number, z0 = 0) => {
    const n = pts.length, sbSide = Math.min(7, sb + 1);
    const top = (i: number) => onPlane(P, u(pts[i][0]), u(pts[i][1]), u(z0 + t / 2));
    const bot = (i: number) => onPlane(P, u(pts[i][0]), u(pts[i][1]), u(z0 - t / 2));
    const cT = onPlane(P, u(c[0]), u(c[1]), u(z0 + t / 2)), cB = onPlane(P, u(c[0]), u(c[1]), u(z0 - t / 2)), nz = mulV(P.z, -1);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tri(cT, top(i), top(j), P.z, front, mat, sb);
      tri(cB, bot(j), bot(i), nz, side, mat, sb);
      const ex = pts[j][0] - pts[i][0], ey = pts[j][1] - pts[i][1];
      const nn = norm(comb(V(0, 0, 0), [P.x, ey], [P.y, -ex]));
      tri(top(i), bot(i), bot(j), nn, side, mat, sbSide);
      tri(top(i), bot(j), top(j), nn, side, mat, sbSide);
    }
  };
  /** Silueta polar r(θ) alrededor del origen del plano. */
  const slab = (P: Plane, shape: (th: number) => number, t: number, front: string | null, side: string | null, mat: MaterialId, sb: number, n = 28, z0 = 0) => {
    const pts = Array.from({ length: n }, (_, i) => { const th = (i / n) * Math.PI * 2; const r = shape(th); return [Math.cos(th) * r, Math.sin(th) * r]; });
    slabPts(P, pts, [0, 0], t, front, side, mat, sb, z0);
  };
  /** Caja: de x0 a x1 a lo largo del plano, ancho w, grosor t. */
  const box = (P: Plane, x0: number, x1: number, w: number, t: number, z0: number, front: string | null, side: string | null, mat: MaterialId, sb: number) => {
    const h = w / 2;
    slabPts(P, [[x0, -h], [x1, -h], [x1, h], [x0, h]], [(x0 + x1) / 2, 0], t, front, side, mat, sb, z0);
  };
  /**
   * Superficie de revolución alrededor de `ax` desde `o`. profile: (radio, altura) en unidades, recorrido de forma
   * que la superficie quede hacia fuera (empieza y acaba en el eje para quedar cerrada).
   */
  const lathe = (o: Vec3, ax: Vec3, profile: [number, number][], color: string | null, mat: MaterialId, sb: number, seg = 16) => {
    const A = norm(ax), e1 = perp(Math.abs(A.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0), A), e2 = cross(A, e1);
    const pt = (r: number, h: number, th: number) => comb(o, [A, u(h)], [e1, u(r) * Math.cos(th)], [e2, u(r) * Math.sin(th)]);
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, h0] = profile[i], [r1, h1] = profile[i + 1];
      const dr = r1 - r0, dh = h1 - h0, l = Math.hypot(dr, dh) || 1;
      const nr = dh / l, nh = -dr / l;
      for (let s = 0; s < seg; s++) {
        const t0 = (s / seg) * Math.PI * 2, t1 = ((s + 1) / seg) * Math.PI * 2;
        const nv = (th: number) => comb(V(0, 0, 0), [A, nh], [e1, nr * Math.cos(th)], [e2, nr * Math.sin(th)]);
        const a = pt(r0, h0, t0), b = pt(r0, h0, t1), c = pt(r1, h1, t1), d = pt(r1, h1, t0);
        if (r0 > 1e-6) tris.push({ p: [a, b, c], n: [nv(t0), nv(t1), nv(t1)], color, mat, sub: sb });
        if (r1 > 1e-6) tris.push({ p: [a, c, d], n: [nv(t0), nv(t1), nv(t0)], color, mat, sub: sb });
      }
    }
  };
  /** Tambor: cilindro de radio r y altura h a lo largo de ax, con parche (claro) en la cara de arriba y aros. */
  const drum = (o: Vec3, ax: Vec3, r: number, h: number, shell: string | null, head: string, rim: string, sb = 5) => {
    lathe(o, ax, [[0, 0], [r, 0], [r, h]], shell, "plastico", sb);
    lathe(o, ax, [[r, h], [r * 0.97, h + 0.004], [0, h + 0.004]], head, "mate", sb + 1);
    lathe(comb(o, [norm(ax), u(h - 0.008)]), ax, [[r * 1.03, 0], [r * 1.03, 0.012]], rim, "metal", sb + 2);
    lathe(o, ax, [[r * 1.03, 0], [r * 1.03, 0.012]], rim, "metal", sb + 2);
  };
  /** Platillo: cono muy plano con la copa en el centro, sobre un soporte desde el suelo. */
  const cymbal = (c: Vec3, ax: Vec3, r: number, color: string | null, sb = 6) => {
    lathe(c, ax, [[0, -0.004], [r * 0.98, -0.008], [r, -0.004], [r * 0.25, 0.004], [r * 0.18, 0.01], [0, 0.012]], color, "metal", sb, 18);
  };
  const stand = (from: Vec3, to: Vec3) => {
    cap(from, to, 0.006, 0.006, "#3a3d46", "metal", 7);
    // Trípode
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      cap(comb(from, [k.up, u(0.08)]), comb(from, [k.Fh, u(Math.cos(a) * 0.07)], [k.Rh, u(Math.sin(a) * 0.07)]), 0.004, 0.004, "#3a3d46", "metal", 7);
    }
  };
  const stick = (s: "L" | "R", toward?: Vec3) => {
    const f = k.fist(s);
    let D = f.D;
    if (toward) { const d = sub(toward, f.G); if (len(d) < u(0.6)) D = norm(d); }
    cap(comb(f.G, [D, -u(0.03)]), comb(f.G, [D, u(0.24)]), 0.006, 0.004, "#d9b98a", "mate", 5);
  };
  const WOOD_DARK = "#2a1a10", METAL = "#9aa1ad";

  switch (id) {
    case "guitarra":
    case "guitarra_electrica":
    case "bajo": {
      // Cuerpo delante de la tripa, algo a la derecha; mástil hacia la izquierda y arriba.
      const elec = id !== "guitarra";
      const C = comb(k.front("spine", 0.68, u(elec ? 0.07 : 0.085)), [k.lat("spine"), u(0.05)]);
      const P = planeOf(C, comb(V(0, 0, 0), [k.lat("spine"), -0.93], [k.axis("spine"), 0.36], [k.fwd("spine"), 0.06]), k.fwd("spine"));
      const t = elec ? 0.035 : 0.055;
      if (!elec) {
        slab(P, guitarShape(0.098, 0.074, 0.13, 0.12), t, c1, c2, "mate", 5);
        // Boca, puente y golpeador
        slab({ ...P, o: onPlane(P, u(0.035), 0, 0) }, () => 0.03, 0.002, "#140c08", "#140c08", "mate", 7, 16, t / 2 + 0.001);
        box(P, -0.085, -0.07, 0.07, 0.008, t / 2 + 0.004, WOOD_DARK, WOOD_DARK, "mate", 7);
      } else {
        // Doble cuerno (como una guitarra eléctrica clásica): elipse con dos salientes hacia el mástil.
        const s = id === "bajo" ? 1.08 : 1;
        const shape = (th: number) => {
          const ex = 0.12 * s, ey = 0.088 * s;
          const base = 1 / Math.hypot(Math.cos(th) / ex, Math.sin(th) / ey);
          const g = (c: number, w: number) => Math.exp(-(((Math.atan2(Math.sin(th - c), Math.cos(th - c))) / w) ** 2));
          return base * (1 + 0.42 * g(0.62, 0.22) + 0.25 * g(-0.68, 0.2) - 0.22 * g(0, 0.25));
        };
        slab({ ...P, o: onPlane(P, u(-0.02), 0, 0) }, shape, t, c1, c2, "plastico", 5);
        // Golpeador (en la parte baja) y dos pastillas cromadas atravesando las cuerdas.
        const guard = (th: number) => shape(th) * 0.42;
        slab({ ...P, o: onPlane(P, u(-0.045), u(-0.035), 0) }, guard, 0.002, c2, c2, "plastico", 6, 24, t / 2 + 0.001);
        for (const x of [-0.075, -0.02]) box(P, x - 0.007, x + 0.007, 0.05, 0.004, t / 2 + 0.004, "#c2c7d0", "#8c939f", "metal", 7);
        for (const [x, y] of [[-0.1, 0.05], [-0.085, 0.072]]) cap(onPlane(P, u(x), u(y), u(t / 2 + 0.004)), onPlane(P, u(x), u(y), u(t / 2 + 0.004)), 0.007, 0.007, "#d9dde4", "metal", 7);
      }
      // Mástil, diapasón y pala
      const x0 = elec ? 0.08 : 0.12, x1 = id === "bajo" ? 0.6 : 0.43;
      box(P, x0, x1, elec ? 0.024 : 0.028, 0.02, t / 2 - 0.012, elec ? "#d8b07a" : WOOD_DARK, elec ? "#d8b07a" : "#5a3418", "mate", 6);
      box(P, x1, x1 + 0.075, 0.042, 0.014, t / 2 - 0.014, elec ? "#d8b07a" : WOOD_DARK, WOOD_DARK, "mate", 7);
      for (const sgn of [-1, 1]) for (const f of [0.2, 0.45, 0.7]) {
        const q = onPlane(P, u(x1 + 0.075 * f), u(0.024 * sgn), u(t / 2 - 0.01));
        cap(q, q, 0.006, 0.006, METAL, "metal", 7);
      }
      // Correa: del tacón del mástil, por encima del hombro izquierdo, por la espalda hasta la base.
      const sh = comb(k.B("clavL").end, [k.axis("chest"), u(0.04)], [k.fwd("chest"), -u(0.01)]);
      const backPt = comb(k.at("chest", 0.45), [k.fwd("chest"), -(k.rAt("chest", 0.45) * (BONE_BY_ID.chest.depth ?? 1) + u(0.012))]);
      const side = comb(k.at("spine", 0.55), [k.lat("spine"), k.rAt("spine", 0.55) + u(0.015)]);
      const pts = [onPlane(P, u(x0 + 0.02), u(0.02), u(-t / 2)), sh, backPt, side, onPlane(P, u(-0.15), 0, 0)];
      for (let i = 0; i < pts.length - 1; i++) cap(pts[i], pts[i + 1], 0.007, 0.007, "#1c1c22", "mate", 7);
      break;
    }
    case "violin": {
      const P = violinPlane(k, U);
      slab(P, guitarShape(0.058, 0.046, 0.085, 0.22), 0.032, c1, c2, "plastico", 5, 26);
      box(P, 0.08, 0.215, 0.016, 0.012, 0.022, "#141010", "#141010", "plastico", 6);
      cap(onPlane(P, u(0.22), 0, u(0.01)), onPlane(P, u(0.235), 0, u(0.012)), 0.011, 0.009, c2, "plastico", 7);
      box(P, -0.095, -0.05, 0.03, 0.008, 0.02, "#141010", "#141010", "plastico", 7); // cordal
      // Arco en la mano derecha, cruzando las cuerdas junto al puente.
      const f = k.fist("R"), bridge = onPlane(P, u(-0.02), 0, u(0.03));
      const d = sub(bridge, f.G);
      const D = len(d) < u(0.4) ? norm(d) : f.D;
      cap(comb(f.G, [D, -u(0.04)]), comb(f.G, [D, u(0.56)]), 0.0045, 0.0035, "#5a3418", "mate", 5);
      const hairOff = perp(P.z, D);
      cap(comb(f.G, [D, -u(0.02)], [hairOff, -u(0.012)]), comb(f.G, [D, u(0.54)], [hairOff, -u(0.006)]), 0.003, 0.003, "#efe9dc", "mate", 6);
      break;
    }
    case "trompeta": {
      const M = k.mouth, D = norm(comb(k.hF, [k.hUp, -0.06]));
      const up = perp(k.hUp, D);
      cap(M, comb(M, [D, u(0.035)]), 0.006, 0.009, c1, "metal");
      cap(comb(M, [D, u(0.035)]), comb(M, [D, u(0.25)]), 0.0075, 0.0075, c1, "metal");
      lathe(comb(M, [D, u(0.22)]), D, [[0, 0], [0.009, 0], [0.016, 0.06], [0.03, 0.1], [0.048, 0.118], [0.042, 0.118], [0, 0.112]], c1, "metal", 6, 16);
      // Segundo tubo por debajo y curvas
      cap(comb(M, [D, u(0.08)], [up, -u(0.04)]), comb(M, [D, u(0.235)], [up, -u(0.04)]), 0.007, 0.007, c1, "metal");
      cap(comb(M, [D, u(0.235)], [up, -u(0.04)]), comb(M, [D, u(0.235)]), 0.007, 0.007, c1, "metal");
      cap(comb(M, [D, u(0.08)], [up, -u(0.04)]), comb(M, [D, u(0.1)]), 0.007, 0.007, c1, "metal");
      // Pistones
      for (const x of [0.13, 0.155, 0.18]) {
        cap(comb(M, [D, u(x)], [up, -u(0.05)]), comb(M, [D, u(x)], [up, u(0.022)]), 0.0085, 0.0085, c1, "metal", 6);
        cap(comb(M, [D, u(x)], [up, u(0.03)]), comb(M, [D, u(x)], [up, u(0.03)]), 0.009, 0.009, c2, "metal", 7);
      }
      break;
    }
    case "flauta": {
      const { E, D } = fluteAxis(k, U);
      cap(comb(E, [D, -u(0.06)]), comb(E, [D, u(0.58)]), 0.009, 0.009, c1, "metal");
      for (let i = 0; i < 9; i++) { const q = comb(E, [D, u(0.16 + i * 0.045)], [perp(k.hUp, D), u(0.009)]); cap(q, q, 0.006, 0.006, c2, "metal", 6); }
      cap(comb(E, [perp(k.hUp, D), u(0.008)]), comb(E, [perp(k.hUp, D), u(0.008)]), 0.008, 0.008, c2, "metal", 7);
      break;
    }
    case "saxofon": {
      const sx = saxPath(k, U);
      cap(sx.M, sx.K1, 0.005, 0.008, "#141414", "plastico", 7);
      cap(sx.K1, sx.K2, 0.008, 0.012, c1, "metal");
      cap(sx.K2, sx.K3, 0.013, 0.02, c1, "metal");
      cap(sx.K3, sx.K4, 0.021, 0.024, c1, "metal");
      lathe(sx.K4, sx.bell, [[0, 0], [0.024, 0], [0.032, 0.07], [0.05, 0.12], [0.056, 0.135], [0.048, 0.135], [0, 0.128]], c1, "metal", 6, 16);
      for (let i = 0; i < 6; i++) { const q = comb(add(sx.K2, mulV(sub(sx.K3, sx.K2), 0.15 + i * 0.14)), [k.fwd("chest"), u(0.017)]); cap(q, q, 0.007, 0.007, c2, "metal", 7); }
      // Cordón al cuello
      cap(sx.K2, comb(k.at("neck", 0.3), [k.fwd("neck"), k.rAt("neck", 0.3)]), 0.004, 0.004, "#1c1c22", "mate", 7);
      break;
    }
    case "microfono": {
      const f = k.fist("R");
      cap(comb(f.G, [f.D, -u(0.07)]), comb(f.G, [f.D, u(0.095)]), 0.013, 0.017, c1, "plastico");
      cap(comb(f.G, [f.D, u(0.1)]), comb(f.G, [f.D, u(0.106)]), 0.021, 0.021, "#3a3d46", "metal", 6);
      const h = comb(f.G, [f.D, u(0.14)]);
      cap(h, h, 0.032, 0.032, c2, "metal", 7);
      break;
    }
    case "maracas": {
      for (const s of ["L", "R"] as const) {
        const f = k.fist(s);
        cap(comb(f.G, [f.D, -u(0.03)]), comb(f.G, [f.D, u(0.09)]), 0.007, 0.009, c2, "mate");
        lathe(comb(f.G, [f.D, u(0.085)]), f.D, [[0, 0], [0.02, 0.005], [0.04, 0.04], [0.038, 0.075], [0.02, 0.098], [0, 0.102]], c1, "plastico", 6, 14);
      }
      break;
    }
    case "pandereta": {
      const f = k.fist("L"), A = perp(f.palm, f.D);
      const C = comb(f.G, [f.D, u(0.1)]);
      lathe(comb(C, [A, -u(0.018)]), A, [[0.082, 0], [0.095, 0], [0.095, 0.036], [0.082, 0.036], [0.082, 0]], c1, "mate", 5, 20);
      lathe(comb(C, [A, u(0.016)]), A, [[0, 0], [0.085, 0], [0.085, 0.003], [0, 0.003]], c2, "mate", 6, 20);
      const e1 = perp(f.D, A), e2 = cross(A, e1);
      for (let i = 0; i < 6; i++) {
        const a = Math.PI * 0.25 + (i / 6) * Math.PI * 1.5;
        const q = comb(C, [e1, u(Math.cos(a) * 0.095)], [e2, u(Math.sin(a) * 0.095)]);
        cap(comb(q, [A, -u(0.012)]), comb(q, [A, u(0.012)]), 0.012, 0.012, "#d9dde4", "metal", 7);
      }
      break;
    }
    case "tambor": {
      const tp = marchingDrum(k, U);
      drum(tp.base, k.axis("spine"), 0.13, 0.11, c1, "#f3efe6", c2 ?? "#b8232f");
      // Correas a los hombros
      for (const s of ["L", "R"] as const) cap(comb(tp.top, [k.lat("spine"), u(s === "L" ? -0.1 : 0.1)]), comb(k.B(`clav${s}`).end, [k.fwd("chest"), u(0.03)]), 0.006, 0.006, "#1c1c22", "mate", 7);
      stick("L", tp.top); stick("R", tp.top);
      break;
    }
    case "bateria": {
      const kit = drumKit(k, U);
      // Taburete
      cap(k.ground(-0.02, 0, 0, U), k.ground(-0.02, 0, 0.24, U), 0.014, 0.014, "#3a3d46", "metal", 7);
      lathe(k.ground(-0.02, 0, 0.24, U), k.up, [[0, 0], [0.075, 0], [0.078, 0.035], [0, 0.04]], "#16161c", "mate", 7, 16);
      // Bombo (de lado, mirando hacia delante), caja, tom aéreo y tom de suelo
      drum(kit.kick, k.Fh, 0.155, 0.15, c1, "#ece6da", METAL);
      drum(kit.snare, k.up, 0.09, 0.06, "#d9dde4", "#f3efe6", METAL, 6);
      stand(k.ground(0.21, -0.07, 0, U), kit.snare);
      drum(kit.tom, kit.tomAx, 0.07, 0.075, c1, "#f3efe6", METAL);
      drum(kit.floorTom, k.up, 0.1, 0.17, c1, "#f3efe6", METAL);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        cap(comb(kit.floorTom, [k.Fh, u(Math.cos(a) * 0.1)], [k.Rh, u(Math.sin(a) * 0.1)]), comb(kit.floorTom, [k.Fh, u(Math.cos(a) * 0.12)], [k.Rh, u(Math.sin(a) * 0.12)], [k.up, -u(kit.floorH)]), 0.004, 0.004, METAL, "metal", 7);
      }
      // Charles, crash y ride
      stand(k.ground(0.16, -0.25, 0, U), kit.hihat);
      cymbal(kit.hihat, k.up, 0.075, c2);
      cymbal(comb(kit.hihat, [k.up, -u(0.015)]), mulV(k.up, -1), 0.075, c2);
      stand(k.ground(0.42, -0.22, 0, U), kit.crash);
      cymbal(kit.crash, kit.crashAx, 0.11, c2);
      stand(k.ground(0.4, 0.3, 0, U), kit.ride);
      cymbal(kit.ride, kit.rideAx, 0.12, c2);
      stick("L", kit.snare); stick("R", kit.hihat);
      break;
    }
    case "teclado": {
      const kb = keyboard(k, U);
      const P = planeOf(kb.c, k.Rh, k.up);
      // Cuerpo, teclas blancas y negras
      box(P, -0.29, 0.29, 0.16, 0.045, 0, c1, c1, "plastico", 5);
      const keysP: Plane = { ...P, o: onPlane(P, 0, u(-0.025), 0) };
      box(keysP, -0.255, 0.255, 0.085, 0.006, 0.026, "#f4f4f2", "#cfcfcf", "mate", 6);
      // Teclas negras entre las blancas, salvo entre mi-fa y si-do.
      const kw = 0.51 / 21;
      for (let i = 0; i < 20; i++) {
        if (i % 7 === 2 || i % 7 === 6) continue;
        const x = -0.255 + (i + 1) * kw;
        box({ ...keysP, o: onPlane(keysP, 0, u(0.018), 0) }, x - 0.006, x + 0.006, 0.05, 0.01, 0.032, "#141416", "#141416", "plastico", 7);
      }
      // Soporte en X
      for (const s of [-1, 1]) {
        cap(k.ground(0.24, -0.22 * s, 0, U), comb(kb.c, [k.Rh, u(0.2 * s)], [k.up, -u(0.025)]), 0.008, 0.008, "#3a3d46", "metal", 7);
        cap(k.ground(0.24, 0.22 * s, 0, U), comb(kb.c, [k.Rh, u(-0.2 * s)], [k.up, -u(0.025)], [k.Fh, u(0.01)]), 0.008, 0.008, "#3a3d46", "metal", 7);
      }
      break;
    }
  }
  return { prims, tris };
}

// ---------- Geometría compartida con los puntos de agarre ----------
type Kit = ReturnType<typeof bodyKit>;
function violinPlane(k: Kit, U: number): Plane {
  const S = k.B("clavL").end;
  const o = comb(S, [k.fwd("chest"), U * 0.075], [k.axis("chest"), U * 0.045], [k.lat("chest"), U * 0.035]);
  const x = comb(V(0, 0, 0), [k.fwd("chest"), 0.8], [k.lat("chest"), -0.5], [k.axis("chest"), -0.12]);
  const P = planeOf(o, x, comb(V(0, 0, 0), [k.axis("chest"), 0.85], [k.lat("chest"), 0.5]));
  return { ...P, o: onPlane(P, U * 0.09, 0, 0) };
}
function fluteAxis(k: Kit, U: number) {
  const E = comb(k.mouth, [k.hF, U * 0.008], [k.hUp, -U * 0.012]);
  const D = norm(comb(V(0, 0, 0), [k.hR, 1], [k.hUp, -0.2], [k.hF, 0.12]));
  return { E, D };
}
function saxPath(k: Kit, U: number) {
  const M = k.mouth;
  const K1 = comb(M, [k.hF, U * 0.05], [k.hUp, -U * 0.07]);
  const K2 = comb(k.front("chest", 0.55, U * 0.07), [k.lat("chest"), U * 0.04]);
  const K3 = comb(k.front("spine", 0.5, U * 0.075), [k.lat("spine"), U * 0.06]);
  const K4 = comb(k.front("spine", 0.28, U * 0.1), [k.lat("spine"), U * 0.09]);
  const bell = norm(comb(V(0, 0, 0), [k.axis("spine"), 0.8], [k.fwd("spine"), 0.45], [k.lat("spine"), 0.25]));
  return { M, K1, K2, K3, K4, bell };
}
function marchingDrum(k: Kit, U: number) {
  const base = comb(k.front("spine", 0.15, U * 0.12), [k.axis("spine"), -U * 0.04]);
  return { base, top: comb(base, [k.axis("spine"), U * 0.115]) };
}
function drumKit(k: Kit, U: number) {
  const floorH = 0.18;
  const tomAx = norm(comb(V(0, 0, 0), [k.up, 0.85], [k.Fh, -0.5]));
  return {
    floorH,
    kick: k.ground(0.36, 0, 0.16, U),
    snare: k.ground(0.21, -0.08, 0.34, U),
    tom: k.ground(0.38, -0.02, 0.4, U), tomAx,
    floorTom: k.ground(0.2, 0.26, floorH, U),
    hihat: k.ground(0.16, -0.25, 0.5, U),
    crash: k.ground(0.42, -0.22, 0.72, U), crashAx: norm(comb(V(0, 0, 0), [k.up, 0.9], [k.Fh, -0.3], [k.Rh, 0.2])),
    ride: k.ground(0.4, 0.3, 0.64, U), rideAx: norm(comb(V(0, 0, 0), [k.up, 0.9], [k.Fh, -0.3], [k.Rh, -0.2])),
  };
}
function keyboard(k: Kit, U: number) {
  return { c: k.ground(0.21, 0, 0.58, U) };
}

/**
 * Dónde van las manos (centro de cada mano) al tocar, y hacia dónde apunta lo que sostienen (aim: el pulgar).
 * En el espacio del esqueleto.
 */
export function instrumentAnchors(sk: Skeleton, id: InstrumentId, worldUp: Vec3 = V(0, -1, 0)) {
  const U = sk.scale, k = bodyKit(sk, worldUp);
  const out: { L?: Vec3; R?: Vec3; aimL?: Vec3; aimR?: Vec3 } = {};
  switch (id) {
    case "guitarra": case "guitarra_electrica": case "bajo": {
      const elec = id !== "guitarra";
      const C = comb(k.front("spine", 0.68, U * (elec ? 0.07 : 0.085)), [k.lat("spine"), U * 0.05]);
      const P = planeOf(C, comb(V(0, 0, 0), [k.lat("spine"), -0.93], [k.axis("spine"), 0.36], [k.fwd("spine"), 0.06]), k.fwd("spine"));
      out.L = onPlane(P, U * (id === "bajo" ? 0.42 : 0.32), -U * 0.03, -U * 0.0);
      out.R = onPlane(P, U * (elec ? -0.04 : 0.02), U * 0.01, U * 0.06);
      break;
    }
    case "violin": {
      const P = violinPlane(k, U);
      out.L = onPlane(P, U * 0.17, -U * 0.025, -U * 0.02);
      const bridge = onPlane(P, -U * 0.02, 0, U * 0.03);
      out.R = comb(bridge, [norm(comb(V(0, 0, 0), [k.lat("chest"), 0.9], [k.fwd("chest"), 0.3], [k.axis("chest"), -0.15])), U * 0.2]);
      out.aimR = bridge;
      break;
    }
    case "trompeta": {
      const M = k.mouth, D = norm(comb(k.hF, [k.hUp, -0.06])), up = perp(k.hUp, D);
      out.R = comb(M, [D, U * 0.155], [up, U * 0.05]);
      out.L = comb(M, [D, U * 0.16], [up, -U * 0.045], [k.hR, -U * 0.02]);
      break;
    }
    case "flauta": {
      const { E, D } = fluteAxis(k, U);
      out.L = comb(E, [D, U * 0.13], [k.hF, U * 0.02], [k.hUp, -U * 0.01]);
      out.R = comb(E, [D, U * 0.36], [k.hF, U * 0.02], [k.hUp, -U * 0.01]);
      break;
    }
    case "saxofon": {
      const s = saxPath(k, U);
      out.L = comb(add(s.K2, mulV(sub(s.K3, s.K2), 0.15)), [k.fwd("chest"), U * 0.03], [k.lat("chest"), -U * 0.01]);
      out.R = comb(add(s.K2, mulV(sub(s.K3, s.K2), 0.95)), [k.fwd("spine"), U * 0.03], [k.lat("spine"), U * 0.02]);
      break;
    }
    case "microfono": {
      out.R = comb(k.mouth, [k.hF, U * 0.12], [k.hUp, -U * 0.15]);
      out.aimR = k.mouth;
      break;
    }
    case "maracas": {
      const c = k.front("chest", 0.75, U * 0.2);
      out.L = comb(c, [k.lat("chest"), -U * 0.12], [k.axis("chest"), U * 0.05]);
      out.R = comb(c, [k.lat("chest"), U * 0.12], [k.axis("chest"), U * 0.02]);
      out.aimL = comb(out.L, [k.axis("chest"), U], [k.lat("chest"), -U * 0.3]);
      out.aimR = comb(out.R, [k.axis("chest"), U], [k.lat("chest"), U * 0.3]);
      break;
    }
    case "pandereta": {
      out.L = comb(k.front("chest", 1, U * 0.12), [k.lat("chest"), -U * 0.16], [k.axis("chest"), U * 0.08]);
      out.aimL = comb(out.L, [k.axis("chest"), U], [k.lat("chest"), U * 0.4]);
      out.R = comb(out.L, [k.lat("chest"), U * 0.14], [k.fwd("chest"), U * 0.02], [k.axis("chest"), -U * 0.05]);
      break;
    }
    case "tambor": {
      const t = marchingDrum(k, U).top;
      out.L = comb(t, [k.lat("spine"), -U * 0.1], [k.axis("spine"), U * 0.1], [k.fwd("spine"), -U * 0.06]);
      out.R = comb(t, [k.lat("spine"), U * 0.1], [k.axis("spine"), U * 0.12], [k.fwd("spine"), -U * 0.06]);
      out.aimL = t; out.aimR = t;
      break;
    }
    case "bateria": {
      const kit = drumKit(k, U);
      out.L = comb(kit.snare, [k.up, U * 0.14], [k.Fh, -U * 0.1], [k.Rh, -U * 0.08]);
      out.R = comb(kit.hihat, [k.up, U * 0.14], [k.Fh, -U * 0.12], [k.Rh, U * 0.14]);
      out.aimL = kit.snare; out.aimR = kit.hihat;
      break;
    }
    case "teclado": {
      const c = keyboard(k, U).c;
      out.L = comb(c, [k.Rh, -U * 0.12], [k.up, U * 0.045], [k.Fh, -U * 0.02]);
      out.R = comb(c, [k.Rh, U * 0.12], [k.up, U * 0.045], [k.Fh, -U * 0.02]);
      break;
    }
  }
  return out;
}
