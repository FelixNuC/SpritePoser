// Rasterizador pixel-art con profundidad: evalúa cada píxel del sprite (sin antialiasing)
// y usa un z-buffer para que las partes se tapen correctamente al girar el maniquí.
// Guarda la normal de cada píxel, así la luz y los materiales se calculan al componer.

import {
  BONES, apply, defaultCamera, projectPoint,
  type BodySettings, type Camera, type PartGroup, type Pose, type PresetId, type Vec3, solve, worldToView,
} from "./model";
import { ITEM_BY_ID, buildEquipment, buildEquipmentTris, type ItemId, type Outfit } from "./equipment";
import { clothPositions, isCloth, rigFor } from "./cloth";
import { CREATURE_BY_ID, creatureGeometry, solveCreature, type CreatureId, type CreaturePose, type CreatureSettings } from "./creature";
import { handPrims, solveHand, type HandPose, type HandSettings } from "./hand";
import { PROP_BY_ID, PUDDLE_THICK, buildProp, liquidUp, liquidWaves, propScale, type PropAnim, type PropId, type PropSettings, type Spill } from "./props";
import { mul, orientMatrix, rotZ } from "./model";

/** Qué se dibuja: el maniquí humanoide (por defecto), la mano articulada o un objeto. */
export type Subject =
  | { kind: "humano" }
  | { kind: "mano"; hand: HandPose; settings: HandSettings }
  | { kind: "criatura"; id: CreatureId; pose: CreaturePose; settings: CreatureSettings }
  | { kind: "objeto"; id: PropId; settings: PropSettings; anim?: PropAnim; spill?: Spill };

export type StyleId = "silueta" | "contorno" | "sombreado" | "lineart";

export const STYLES: { id: StyleId; label: string }[] = [
  { id: "sombreado", label: "Sombreado" },
  { id: "contorno", label: "Contorno" },
  { id: "silueta", label: "Silueta" },
  { id: "lineart", label: "Solo línea" },
];

// [contorno, muy oscuro, sombra, base, luz]
export type Palette = { id: string; label: string; colors: [string, string, string, string, string] };

export const PALETTES: Palette[] = [
  { id: "gris", label: "Maniquí gris", colors: ["#1b1b24", "#4a4a5c", "#71718a", "#a3a3b8", "#d6d6e4"] },
  { id: "madera", label: "Madera", colors: ["#2b160e", "#6b3a22", "#9c5b34", "#c98a52", "#ecc28a"] },
  { id: "piel", label: "Piel", colors: ["#3a1f1d", "#8a4b3c", "#c07a5d", "#e8a882", "#fbd3b4"] },
  { id: "azul", label: "Boceto azul", colors: ["#0f1b3d", "#24407a", "#3a67b8", "#6c9be0", "#b5d3ff"] },
  { id: "verde", label: "Game Boy", colors: ["#0f380f", "#0f380f", "#306230", "#8bac0f", "#9bbc0f"] },
];

export type MaterialId = "mate" | "plastico" | "metal" | "cristal" | "luz";

export const MATERIALS: { id: MaterialId; label: string }[] = [
  { id: "mate", label: "Mate" },
  { id: "plastico", label: "Plástico" },
  { id: "metal", label: "Metal" },
  { id: "cristal", label: "Cristal" },
  { id: "luz", label: "Luz" },
];

/** Luz que emiten las partes de material Luz (y la hoja de la espada láser, con su propio color). */
export type Emission = {
  color: string; // color de las partes del cuerpo con material Luz
  range: number; // alcance de la iluminación, en alturas de maniquí (0 = no ilumina alrededor)
  strength: number; // intensidad 0..1
};
export const defaultEmission = (): Emission => ({ color: "#ffd166", range: 0.22, strength: 0.8 });

/** Partes del cuerpo a las que se puede asignar material (busto y glúteos siguen al torso). */
export type MaterialPart = Exclude<PartGroup, "bust" | "glutes">;
export const MATERIAL_PARTS: { id: MaterialPart; label: string }[] = [
  { id: "head", label: "Cabeza" },
  { id: "torso", label: "Torso" },
  { id: "armL", label: "Brazo izq." },
  { id: "armR", label: "Brazo der." },
  { id: "legL", label: "Pierna izq." },
  { id: "legR", label: "Pierna der." },
];
export type Materials = Record<MaterialPart, MaterialId>;
export const defaultMaterials = (): Materials => ({ head: "mate", torso: "mate", armL: "mate", armR: "mate", legL: "mate", legR: "mate" });

/** Dirección de la luz por defecto (hacia la luz, en el mundo): arriba a la izquierda, delante. */
export const DEFAULT_LIGHT: Vec3 = (() => {
  const v = { x: -0.5, y: -0.72, z: -0.48 };
  const n = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / n, y: v.y / n, z: v.z / n };
})();

export type RenderOptions = {
  resolution: number;
  preset: PresetId;
  body: BodySettings;
  pose: Pose;
  style: StyleId;
  palette: Palette;
  light?: Vec3; // dirección hacia la luz (unitaria), en el mundo: gira con la cámara, no con el personaje
  camera?: Camera;
  materials?: Materials;
  outfit?: Outfit;
  /** Forma guardada de cada tela (coordenadas locales del personaje); sin ella, la tela cae en reposo. */
  cloth?: Partial<Record<ItemId, Float32Array>>;
  /** La tela se está simulando ahora mismo: se dibuja tal cual, sin volver a dejarla caer. */
  clothLive?: boolean;
  /** Postura con la que se guardó la forma de la tela. */
  clothPose?: Pose;
  emission?: Emission;
  subject?: Subject;
};

type Shape = {
  a: Vec3; b: Vec3; // extremos del eje (si a == b, es una esfera)
  r0: number; r1: number; // radio aparente en pantalla
  group: number;
  far: boolean; // extremidad en el lado alejado de la cámara (tono más oscuro)
  mat: number;
  bz?: number; // escala del abultamiento hacia la cámara (secciones elípticas); 1 = redonda
  pal: number; // 0 = paleta del maniquí; >0 = color propio del equipo
};

/**
 * Sección elíptica (radio r en `lat`, r·depth en `fwd`) de una cápsula a→b vista en pantalla:
 * k = factor del radio aparente, bz = abultamiento hacia la cámara relativo a ese radio.
 */
function ellipse(a: Vec3, b: Vec3, lat: Vec3, fwd: Vec3, depth: number) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = Math.hypot(dx, dy);
  const p = l2 > 1e-6 ? { x: -dy / l2, y: dx / l2 } : { x: 1, y: 0 };
  const pl = lat.x * p.x + lat.y * p.y;
  const pf = (fwd.x * p.x + fwd.y * p.y) * depth;
  const k = Math.max(Math.sqrt(pl * pl + pf * pf), 1e-3);
  const zl = lat.z, zf = fwd.z * depth;
  return { k, bz: Math.sqrt(zl * zl + zf * zf) / k };
}

const GROUP_IDS: Record<PartGroup, number> = { torso: 1, head: 2, armL: 3, armR: 4, legL: 5, legR: 6, bust: 7, glutes: 8 };
const MAT_IDS: Record<MaterialId, number> = { mate: 0, plastico: 1, metal: 2, cristal: 3, luz: 4 };
const GLASS = 3;
const LIGHT = 4;

type RGB = [number, number, number];
function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Triángulo de tela (vértices en pantalla y normales por vértice, hacia fuera). */
type Tri = { p: [Vec3, Vec3, Vec3]; n: [Vec3, Vec3, Vec3]; group: number; mat: number; pal: number };

/** Mano articulada: cápsulas del esqueleto de la mano, con el material del "Torso" (o el de todo el cuerpo). */
function handShapes(o: RenderOptions, subj: Extract<Subject, { kind: "mano" }>, mats: Materials, palOf: (color: string | null) => number) {
  const sk = solveHand(o.pose, subj.hand, subj.settings, o.resolution, o.camera);
  const mat = MAT_IDS[mats.torso];
  const pal = mat === LIGHT ? palOf((o.emission ?? defaultEmission()).color) : 0;
  const shapes: Shape[] = handPrims(sk).map((p) => {
    let k = 1, bz = 1;
    if (p.ell) ({ k, bz } = ellipse(p.a, p.b, p.ell.lat, p.ell.fwd, p.ell.depth));
    return { a: p.a, b: p.b, r0: p.r0 * k, r1: p.r1 * k, bz, group: p.group, far: p.far, mat, pal };
  });
  return { shapes, tris: [] as Tri[], scale: sk.scale };
}

/** Criatura: cápsulas del esqueleto y detalles (ojos, plumas, membranas…). Material: el del "Torso". */
function creatureShapes(o: RenderOptions, subj: Extract<Subject, { kind: "criatura" }>, mats: Materials, palOf: (color: string | null) => number) {
  const def = CREATURE_BY_ID[subj.id];
  const sk = solveCreature(def, o.pose, subj.pose, subj.settings, o.resolution, o.camera);
  const geo = creatureGeometry(def, sk, subj.settings, subj.pose);
  const shaded = o.style === "sombreado";
  const body = MAT_IDS[mats.torso];
  const matId = (m?: MaterialId) => (m ? (shaded || m === "luz" || m === "cristal" ? MAT_IDS[m] : 0) : body);
  const shapes: Shape[] = geo.prims.map((p) => {
    let k = 1, bz = 1;
    if (p.ell) ({ k, bz } = ellipse(p.a, p.b, p.ell.lat, p.ell.fwd, p.ell.depth));
    const mat = matId(p.mat);
    return { a: p.a, b: p.b, r0: p.r0 * k, r1: p.r1 * k, bz, group: p.group, far: !!p.far, mat, pal: mat === LIGHT ? palOf((o.emission ?? defaultEmission()).color) : palOf(p.color) };
  });
  const tris: Tri[] = geo.tris.map((t) => ({ p: t.p, n: t.n, group: t.group, mat: matId(t.mat), pal: palOf(t.color) }));
  return { shapes, tris, scale: sk.scale };
}

/** Objeto: primitivas y triángulos locales llevados a la vista (los efectos planos solo giran en el plano). */
function propShapes(o: RenderOptions, subj: Extract<Subject, { kind: "objeto" }>, palOf: (color: string | null) => number) {
  const geo = buildProp(subj.id, subj.settings, subj.anim, liquidUp(o.pose, subj.anim), subj.anim && liquidWaves(o.pose, subj.anim));
  const cam = o.camera ?? defaultCamera();
  const S = propScale(o.resolution, subj.settings);
  const R = geo.billboard ? rotZ(cam.rotation + o.pose.rotation) : mul(orientMatrix(cam), orientMatrix(o.pose));
  const origin = projectPoint(cam, { x: o.pose.x, y: o.pose.y, z: o.pose.z ?? 0 }, o.resolution);
  const P = (v: Vec3): Vec3 => { const w = apply(R, v); return { x: origin.x + w.x * S, y: origin.y + w.y * S, z: origin.z + w.z * S }; };
  const N = (v: Vec3): Vec3 => apply(R, v);
  const shaded = o.style === "sombreado";
  // La luz y el cristal (transparente) se mantienen en todos los estilos; el resto solo con Sombreado.
  const matId = (m: MaterialId) => (shaded || m === "luz" || m === "cristal" ? MAT_IDS[m] : 0);
  const shapes: Shape[] = geo.prims.map((p) => {
    const a = P(p.a), b = P(p.b);
    let k = 1, bz = 1;
    if (p.ell) ({ k, bz } = ellipse(a, b, N(p.ell.lat), N(p.ell.fwd), p.ell.depth));
    return { a, b, r0: p.r0 * S * k, r1: p.r1 * S * k, bz, group: 30 + p.part, far: false, mat: matId(p.mat), pal: palOf(p.color) };
  });
  const tris: Tri[] = geo.tris.map((t) => ({
    p: [P(t.p[0]), P(t.p[1]), P(t.p[2])], n: [N(t.n[0]), N(t.n[1]), N(t.n[2])], group: 30 + t.part, mat: matId(t.mat), pal: palOf(t.color),
  }));
  // Líquido derramado: gotas (esferas) y charcos (manchas planas en el suelo), en el mundo.
  if (subj.spill && PROP_BY_ID[subj.id].liquid) {
    const lc = palOf(subj.settings.color2), lm = subj.settings.glow ? LIGHT : matId("plastico");
    const toView = (p: Vec3) => projectPoint(cam, p, o.resolution);
    // Gotas estiradas según su velocidad: las que salen seguidas se solapan y forman un chorro continuo.
    for (const d of subj.spill.drops) {
      const v = toView(d.p), r = Math.max(0.6, Math.cbrt(d.vol) * 0.75);
      const k = 1 / 35, tail = toView({ x: d.p.x - d.v.x * k, y: d.p.y - d.v.y * k, z: d.p.z - d.v.z * k });
      shapes.push({ a: tail, b: v, r0: r * 0.7, r1: r, group: 41, far: false, mat: lm, pal: lc });
    }
    // Charco: lámina abombada (borde irregular a ras de suelo, centro algo más alto) para que se vea también de lado.
    const nrm = (v: Vec3) => { const l = Math.hypot(v.x, v.y, v.z) || 1; return worldToView(cam, { x: v.x / l, y: v.y / l, z: v.z / l }); };
    subj.spill.puddles.forEach((pd, k) => {
      // Se extiende al caer: empieza recogido y abombado y se va abriendo hasta su grosor final.
      const spread = Math.max(0.15, 1 - Math.exp(-(pd.age ?? 10) * 2.2));
      const R = Math.sqrt(pd.vol / (Math.PI * PUDDLE_THICK * S)) * Math.sqrt(spread);
      const h = Math.max(1.1, Math.min(R * 0.25, (PUDDLE_THICK * S * 1.5) / spread));
      const n = 18;
      const edge = (i: number, f: number) => {
        const th = (i / n) * Math.PI * 2;
        const rr = R * f * (1 + 0.13 * Math.sin(3 * th + pd.seed) + 0.07 * Math.sin(5 * th + pd.seed * 2.3));
        return { x: pd.x + Math.cos(th) * rr, y: pd.y - h * (1 - f * f), z: pd.z + Math.sin(th) * rr, nx: Math.cos(th) * f, nz: Math.sin(th) * f };
      };
      const c = { x: pd.x, y: pd.y - h, z: pd.z };
      const g = 42 + (k % 8);
      for (let i = 0; i < n; i++) {
        const o1 = edge(i, 1), o2 = edge(i + 1, 1), i1 = edge(i, 0.6), i2 = edge(i + 1, 0.6);
        const N = (e: { nx: number; nz: number }, up: number) => nrm({ x: e.nx, y: -up, z: e.nz });
        tris.push({ p: [toView(c), toView(i1), toView(i2)], n: [nrm({ x: 0, y: -1, z: 0 }), N(i1, 1.6), N(i2, 1.6)], group: g, mat: lm, pal: lc });
        tris.push({ p: [toView(i1), toView(o1), toView(o2)], n: [N(i1, 1.6), N(o1, 0.7), N(o2, 0.7)], group: g, mat: lm, pal: lc });
        tris.push({ p: [toView(i1), toView(o2), toView(i2)], n: [N(i1, 1.6), N(o2, 0.7), N(i2, 1.6)], group: g, mat: lm, pal: lc });
      }
    });
  }
  if (subj.id === "burbuja") {
    // Brillos de la pompa: siempre en el lado que mira a la cámara, arriba a la izquierda.
    const c = P({ x: 0, y: -0.5, z: 0 });
    for (const [dx, dy, r] of [[-0.17, -0.19, 0.075], [0.2, 0.14, 0.035]]) {
      const h = { x: c.x + dx * S, y: c.y + dy * S, z: c.z - 0.42 * S };
      shapes.push({ a: h, b: h, r0: r * S, r1: r * S, group: 40, far: false, mat: LIGHT, pal: palOf(subj.settings.color2) });
    }
  }
  return { shapes, tris, scale: S };
}

function buildShapes(o: RenderOptions, mats: Materials, palOf: (color: string | null) => number): { shapes: Shape[]; tris: Tri[]; scale: number } {
  if (o.subject?.kind === "mano") return handShapes(o, o.subject, mats, palOf);
  if (o.subject?.kind === "criatura") return creatureShapes(o, o.subject, mats, palOf);
  if (o.subject?.kind === "objeto") return propShapes(o, o.subject, palOf);
  const sk = solve(o.pose, o.preset, o.body, o.resolution, o.camera);
  // Las partes del cuerpo de material Luz brillan con el color de la luz emitida.
  const bodyPal = (mat: number) => (mat === LIGHT ? palOf((o.emission ?? defaultEmission()).color) : 0);
  const farLimit = sk.root.z + sk.scale * 0.03;
  const matOf = (part: PartGroup) => MAT_IDS[mats[part === "bust" || part === "glutes" ? "torso" : part]];
  const shapes: Shape[] = [];
  for (const def of BONES) {
    if (!def.visible) continue;
    const bone = sk.bones[def.id];
    let a = bone.start, b = bone.end;
    if (def.inset) {
      // La cabeza se dibuja entera entre la base del cuello y la coronilla.
      const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
      const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len, z: (b.z - a.z) / len };
      const r = Math.min(bone.r0, len / 2);
      a = { x: a.x + u.x * r, y: a.y + u.y * r, z: a.z + u.z * r };
      b = { x: b.x - u.x * r, y: b.y - u.y * r, z: b.z - u.z * r };
    }
    // Sección elíptica (torso más plano de delante a atrás): radio aparente según la orientación.
    let k = 1, bz = 1;
    const depth = def.depth ?? 1;
    if (depth !== 1) {
      // Profundidad real hacia la cámara: de frente el torso es más plano que ancho.
      ({ k, bz } = ellipse(a, b, apply(bone.frame, { x: 0, y: 1, z: 0 }), apply(bone.frame, { x: 0, y: 0, z: 1 }), depth));
    }
    const mid = (a.z + b.z) / 2;
    const isLimb = def.part !== "torso" && def.part !== "head";
    shapes.push({ a, b, r0: bone.r0 * k, r1: bone.r1 * k, group: GROUP_IDS[def.part], far: isLimb && mid > farLimit, mat: matOf(def.part), bz, pal: bodyPal(matOf(def.part)) });
  }
  for (const c of sk.extras) {
    const isLimb = c.part !== "torso" && c.part !== "head" && c.part !== "bust";
    shapes.push({ a: c.center, b: c.end ?? c.center, r0: c.r, r1: c.r, group: GROUP_IDS[c.part], far: isLimb && c.center.z > farLimit, mat: matOf(c.part), pal: bodyPal(matOf(c.part)) });
  }
  for (const c of sk.glutes) {
    shapes.push({ a: c.center, b: c.center, r0: c.r, r1: c.r, group: GROUP_IDS.glutes, far: false, mat: matOf("glutes"), pal: bodyPal(matOf("glutes")) });
  }
  for (const c of sk.bust) {
    shapes.push({ a: c.center, b: c.center, r0: c.r, r1: c.r, group: GROUP_IDS.bust, far: false, mat: matOf("bust"), pal: bodyPal(matOf("bust")) });
  }
  shapes.push({ a: sk.nose.center, b: sk.nose.center, r0: sk.nose.r, r1: sk.nose.r, group: GROUP_IDS.head, far: false, mat: matOf("head"), pal: bodyPal(matOf("head")) });

  // Equipo: cada objeto (y cada zona suya) es un grupo propio, para que tenga contorno sobre el cuerpo.
  const shaded = o.style === "sombreado";
  // La vertical del mundo vista desde la cámara: batería y teclado se apoyan en el suelo.
  const worldUp = worldToView(o.camera ?? defaultCamera(), { x: 0, y: -1, z: 0 });
  for (const p of buildEquipment(sk, o.outfit, worldUp)) {
    let k = 1, bz = 1;
    if (p.ell) ({ k, bz } = ellipse(p.a, p.b, p.ell.lat, p.ell.fwd, p.ell.depth));
    shapes.push({
      a: p.a, b: p.b, r0: p.r0 * k, r1: p.r1 * k, bz, far: p.far,
      // Lo que emite luz brilla en cualquier estilo; el resto de materiales solo con Sombreado.
      group: p.group, mat: shaded || p.mat === "luz" ? MAT_IDS[p.mat] : 0, pal: palOf(p.color),
    });
  }

  const tris: Tri[] = [];
  for (const t of buildEquipmentTris(sk, o.outfit, worldUp)) {
    tris.push({ p: t.p, n: t.n, group: t.group, mat: shaded || t.mat === "luz" ? MAT_IDS[t.mat] : 0, pal: palOf(t.color) });
  }
  // Telas: se simulan en el mundo (sin cámara) y se proyectan.
  const clothItems = (o.outfit?.items ?? []).filter(isCloth);
  if (clothItems.length) {
    const skW = solve(o.pose, o.preset, o.body, o.resolution);
    const cam = o.camera ?? defaultCamera();
    for (const item of clothItems) {
      const rig = rigFor(item, skW);
      if (!rig) continue;
      const P = clothPositions(rig, o.pose, o.cloth?.[item], o.clothLive, o.clothPose);
      const itemIdx = o.outfit!.items.indexOf(item);
      const color = o.outfit!.usePalette ? null : o.outfit!.colors[item] ?? ITEM_BY_ID[item].color;
      const pal = palOf(color);
      const V: Vec3[] = [];
      for (let i = 0; i < P.length; i += 3) V.push(projectPoint(cam, { x: P[i], y: P[i + 1], z: P[i + 2] }, o.resolution));
      const N: Vec3[] = V.map(() => ({ x: 0, y: 0, z: 0 }));
      // Cada pieza (cuerpo, mangas, perneras) es una malla; sus normales se suavizan dentro de la pieza.
      const faces: [number, number, number, number, number][] = [];
      for (const pt of rig.patches) {
        const { cols, rows, wrap, start } = pt;
        const id = (r: number, c: number) => start + r * cols + (c % cols);
        for (let r = 0; r < rows - 1; r++) for (let c = 0; c < (wrap ? cols : cols - 1); c++) {
          faces.push([id(r, c), id(r, c + 1), id(r + 1, c), pt.outward, pt.sub], [id(r, c + 1), id(r + 1, c + 1), id(r + 1, c), pt.outward, pt.sub]);
        }
      }
      for (const [a, b, c, w] of faces) {
        const e1 = { x: V[b].x - V[a].x, y: V[b].y - V[a].y, z: V[b].z - V[a].z };
        const e2 = { x: V[c].x - V[a].x, y: V[c].y - V[a].y, z: V[c].z - V[a].z };
        const n = { x: (e1.y * e2.z - e1.z * e2.y) * w, y: (e1.z * e2.x - e1.x * e2.z) * w, z: (e1.x * e2.y - e1.y * e2.x) * w };
        for (const v of [a, b, c]) { N[v].x += n.x; N[v].y += n.y; N[v].z += n.z; }
      }
      for (const n of N) { const l = Math.hypot(n.x, n.y, n.z) || 1; n.x /= l; n.y /= l; n.z /= l; }
      for (const [a, b, c, , sb] of faces) tris.push({ p: [V[a], V[b], V[c]], n: [N[a], N[b], N[c]], group: 16 + itemIdx * 8 + sb, mat: 0, pal });
    }
  }
  return { shapes, tris, scale: sk.scale };
}

/** Rasteriza triángulos de tela (dos caras: si se ve el interior, se pinta como forro, más oscuro). */
function rasterizeTris(tris: Tri[], ox: number, oy: number, W: number, H: number, layer: Layer) {
  for (const t of tris) {
    const [A, B, C] = t.p;
    const x0 = Math.max(ox, Math.floor(Math.min(A.x, B.x, C.x))), x1 = Math.min(ox + W - 1, Math.ceil(Math.max(A.x, B.x, C.x)));
    const y0 = Math.max(oy, Math.floor(Math.min(A.y, B.y, C.y))), y1 = Math.min(oy + H - 1, Math.ceil(Math.max(A.y, B.y, C.y)));
    const den = (B.y - C.y) * (A.x - C.x) + (C.x - B.x) * (A.y - C.y);
    if (Math.abs(den) < 1e-6) continue;
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const w0 = ((B.y - C.y) * (px - C.x) + (C.x - B.x) * (py - C.y)) / den;
        const w1 = ((C.y - A.y) * (px - C.x) + (A.x - C.x) * (py - C.y)) / den;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
        const z = A.z * w0 + B.z * w1 + C.z * w2;
        const i = (y - oy) * W + (x - ox);
        if (z >= layer.z[i]) continue;
        let nx = t.n[0].x * w0 + t.n[1].x * w1 + t.n[2].x * w2;
        let ny = t.n[0].y * w0 + t.n[1].y * w1 + t.n[2].y * w2;
        let nz = t.n[0].z * w0 + t.n[1].z * w1 + t.n[2].z * w2;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        const inside = nz > 0;
        if (inside) { nx = -nx; ny = -ny; nz = -nz; }
        layer.z[i] = z;
        layer.group[i] = t.group;
        layer.far[i] = inside ? 1 : 0;
        layer.mat[i] = t.mat;
        layer.pal[i] = t.pal;
        layer.n[i * 3] = nx; layer.n[i * 3 + 1] = ny; layer.n[i * 3 + 2] = nz;
      }
    }
  }
}

/** Capa de rasterizado: lo más cercano a la cámara de un conjunto de formas. */
class Layer {
  z: Float32Array; group: Uint8Array; far: Uint8Array; mat: Uint8Array; pal: Uint8Array; n: Float32Array;
  constructor(size: number) {
    this.z = new Float32Array(size).fill(Infinity);
    this.pal = new Uint8Array(size);
    this.group = new Uint8Array(size);
    this.far = new Uint8Array(size);
    this.mat = new Uint8Array(size);
    this.n = new Float32Array(size * 3);
  }
}

/** Rasteriza en un búfer de W×H cuyo píxel (0,0) es el píxel (ox, oy) del sprite. */
function rasterize(shapes: Shape[], ox: number, oy: number, W: number, H: number, layer: Layer) {
  for (const s of shapes) {
    const rMax = Math.max(s.r0, s.r1, 0.5);
    const x0 = Math.max(ox, Math.floor(Math.min(s.a.x, s.b.x) - rMax - 1));
    const x1 = Math.min(ox + W - 1, Math.ceil(Math.max(s.a.x, s.b.x) + rMax + 1));
    const y0 = Math.max(oy, Math.floor(Math.min(s.a.y, s.b.y) - rMax - 1));
    const y1 = Math.min(oy + H - 1, Math.ceil(Math.max(s.a.y, s.b.y) + rMax + 1));
    const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, dz = s.b.z - s.a.z;
    const l2 = dx * dx + dy * dy;

    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((px - s.a.x) * dx + (py - s.a.y) * dy) / l2)) : 0;
        const vx = px - (s.a.x + dx * t);
        const vy = py - (s.a.y + dy * t);
        // Radio mínimo de medio píxel para que las partes finas no desaparezcan.
        const r = Math.max(s.r0 + (s.r1 - s.r0) * t, 0.5);
        const d2 = vx * vx + vy * vy;
        if (d2 > r * r) continue;
        const h = Math.sqrt(r * r - d2); // abultamiento hacia la cámara
        const bz = s.bz ?? 1;
        const z = s.a.z + dz * t - h * bz;
        const i = (y - oy) * W + (x - ox);
        if (z >= layer.z[i]) continue;
        layer.z[i] = z;
        layer.group[i] = s.group;
        layer.far[i] = s.far ? 1 : 0;
        layer.mat[i] = s.mat;
        layer.pal[i] = s.pal;
        // Normal de la superficie (elipsoide con z escalado por bz).
        const nzr = h / bz, nl = Math.hypot(vx, vy, nzr) || 1;
        layer.n[i * 3] = vx / nl; layer.n[i * 3 + 1] = vy / nl; layer.n[i * 3 + 2] = -nzr / nl;
      }
    }
  }
}

export type Clip = { x0: number; y0: number; x1: number; y1: number }; // [x0, x1) × [y0, y1), píxeles del sprite
export type SpriteImage = { img: ImageData; x: number; y: number } | null;

/**
 * Renderiza el maniquí. Solo calcula el rectángulo que ocupa la figura (recortado a `clip`,
 * por defecto el marco resolution × resolution) y devuelve la imagen con su posición en el sprite.
 */
export function renderSprite(o: RenderOptions, clip?: Clip): SpriteImage {
  const c0 = clip ?? { x0: 0, y0: 0, x1: o.resolution, y1: o.resolution };
  const shaded = o.style === "sombreado";
  // Los materiales solo tienen sentido con luz (estilo Sombreado).
  const mats = shaded && o.materials ? o.materials : defaultMaterials();
  const L = o.camera ? worldToView(o.camera, o.light ?? DEFAULT_LIGHT) : (o.light ?? DEFAULT_LIGHT);
  // Vector medio para el brillo especular (la cámara mira hacia +z).
  const H = (() => { const v = { x: L.x, y: L.y, z: L.z - 1 }; const m = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / m, y: v.y / m, z: v.z / m }; })();

  // Paletas: 0 = la del maniquí; el resto, una rampa por cada color de equipo.
  const OUT0 = hexToRgb(o.palette.colors[0]);
  const ramps: RGB[][] = [o.palette.colors.map(hexToRgb)];
  const palIdx = new Map<string, number>();
  const palOf = (color: string | null) => {
    if (!color) return 0;
    let i = palIdx.get(color);
    if (i === undefined) {
      const c = hexToRgb(color);
      const k = (f: number): RGB => [c[0] * f, c[1] * f, c[2] * f];
      i = ramps.length;
      ramps.push([OUT0, k(0.42), k(0.68), c, mix(c, [255, 255, 255], 0.35)]);
      palIdx.set(color, i);
    }
    return i;
  };
  const { shapes, tris, scale } = buildShapes(o, mats, palOf);
  const emission = o.emission ?? defaultEmission();
  // Fuentes de luz: las piezas de material Luz (segmentos con su color).
  const emitters = shapes.filter((s) => s.mat === LIGHT).map((s) => ({ a: s.a, b: s.b, r: Math.max(s.r0, s.r1), c: ramps[s.pal][3] }));
  // Mallas que brillan (líquidos, gemas): una fuente por pieza, en su centro.
  const lightTris = new Map<number, Tri[]>();
  for (const t of tris) if (t.mat === LIGHT) lightTris.set(t.group, [...(lightTris.get(t.group) ?? []), t]);
  for (const ts of lightTris.values()) {
    const pts = ts.flatMap((t) => t.p);
    const c = pts.reduce((a, p) => ({ x: a.x + p.x / pts.length, y: a.y + p.y / pts.length, z: a.z + p.z / pts.length }), { x: 0, y: 0, z: 0 });
    const r = Math.max(...pts.map((p) => Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z))) * 0.7;
    emitters.push({ a: c, b: c, r, c: ramps[ts[0].pal][3] });
  }
  const glowR = Math.max(1, Math.round(o.resolution / 64)); // halo alrededor de lo que brilla, en px
  // Rectángulo de la figura (+2 px para el contorno), recortado.
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const sh of shapes) {
    const r = Math.max(sh.r0, sh.r1, 0.5) + 2 + (sh.mat === LIGHT ? 3 : 0);
    bx0 = Math.min(bx0, sh.a.x - r, sh.b.x - r); bx1 = Math.max(bx1, sh.a.x + r, sh.b.x + r);
    by0 = Math.min(by0, sh.a.y - r, sh.b.y - r); by1 = Math.max(by1, sh.a.y + r, sh.b.y + r);
  }
  for (const t of tris) for (const v of t.p) {
    bx0 = Math.min(bx0, v.x - 2); bx1 = Math.max(bx1, v.x + 2); by0 = Math.min(by0, v.y - 2); by1 = Math.max(by1, v.y + 2);
  }
  const ox = Math.max(c0.x0, Math.floor(bx0)), oy = Math.max(c0.y0, Math.floor(by0));
  const W = Math.min(c0.x1, Math.ceil(bx1)) - ox, Hh = Math.min(c0.y1, Math.ceil(by1)) - oy;
  if (!(W > 0 && Hh > 0)) return null;

  const solid = new Layer(W * Hh);
  const glass = new Layer(W * Hh);
  rasterize(shapes.filter((s) => s.mat !== GLASS), ox, oy, W, Hh, solid);
  rasterizeTris(tris.filter((t) => t.mat !== GLASS), ox, oy, W, Hh, solid);
  rasterizeTris(tris.filter((t) => t.mat === GLASS), ox, oy, W, Hh, glass);
  rasterize(shapes.filter((s) => s.mat === GLASS), ox, oy, W, Hh, glass);

  const [OUT, , , , LIGHTC] = ramps[0];
  const specOf = ramps.map((r) => mix(r[4], [255, 255, 255], 0.7));
  const img = new ImageData(W, Hh);
  const data = img.data;

  const hasSolid = (i: number) => solid.group[i] !== 0;
  const isLight = (i: number) => solid.group[i] !== 0 && solid.mat[i] === LIGHT;
  /** Color del halo si (x, y) está cerca de un píxel que brilla. */
  const glowAt = (x: number, y: number): RGB | null => {
    for (let dy = -glowR; dy <= glowR; dy++) for (let dx = -glowR; dx <= glowR; dx++) {
      if (dx * dx + dy * dy > glowR * glowR + glowR) continue;
      const nx = x + dx, ny = y + dy;
      if (inside(nx, ny) && isLight(ny * W + nx)) return ramps[solid.pal[ny * W + nx]][3];
    }
    return null;
  };
  /** Luz que reciben las superficies cercanas a una fuente (difusa, con caída por distancia). */
  const R = emission.range * scale;
  const received = (i: number, px: number, py: number): { k: number; c: RGB } | null => {
    if (!emitters.length || R <= 0 || emission.strength <= 0) return null;
    const pz = solid.z[i], nx = solid.n[i * 3], ny = solid.n[i * 3 + 1], nz = solid.n[i * 3 + 2];
    let best = 0, col: RGB = emitters[0].c;
    let sum = 0;
    for (const e of emitters) {
      const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, dz = e.b.z - e.a.z;
      const l2 = dx * dx + dy * dy + dz * dz;
      const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((px - e.a.x) * dx + (py - e.a.y) * dy + (pz - e.a.z) * dz) / l2)) : 0;
      const vx = e.a.x + dx * t - px, vy = e.a.y + dy * t - py, vz = e.a.z + dz * t - pz;
      const d = Math.hypot(vx, vy, vz) || 1e-6;
      const fall = Math.max(0, 1 - Math.max(0, d - e.r) / R);
      if (fall <= 0) continue;
      const lam = Math.max(0, (nx * vx + ny * vy + nz * vz) / d) * 0.75 + 0.25;
      const k = fall * fall * lam;
      sum += k;
      if (k > best) { best = k; col = e.c; }
    }
    return sum > 0 ? { k: Math.min(1, sum * emission.strength), c: col } : null;
  };
  const hasGlass = (i: number) => glass.group[i] !== 0 && glass.z[i] < solid.z[i];
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < Hh;
  const filled = (x: number, y: number) => inside(x, y) && (hasSolid(y * W + x) || hasGlass(y * W + x));
  // Separación mínima de profundidad (px) para trazar contorno interior entre partes.
  const zGap = Math.max(0.6, o.resolution / 96);
  const NB = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  const innerEdge = (layer: Layer, x: number, y: number, other?: Layer) => {
    const i = y * W + x;
    for (const [dx, dy] of NB) {
      const nx = x + dx, ny = y + dy;
      if (!inside(nx, ny)) continue;
      const j = ny * W + nx;
      if (layer.group[j] !== 0 && layer.group[j] !== layer.group[i] && layer.z[j] < layer.z[i] - zGap) return true;
      if (other && other.group[j] !== 0 && other.z[j] < layer.z[i] - zGap) return true;
    }
    return false;
  };

  /** Color de una superficie opaca según su material y la luz. */
  const surface = (layer: Layer, i: number): RGB => {
    const far = layer.far[i] === 1;
    const [, DEEP, SHADOW, BASE, LIGHTC] = ramps[layer.pal[i]];
    const SPEC = specOf[layer.pal[i]];
    if (!shaded) return far ? SHADOW : BASE;
    const nx = layer.n[i * 3], ny = layer.n[i * 3 + 1], nz = layer.n[i * 3 + 2];
    const lit = nx * L.x + ny * L.y + nz * L.z;
    const spec = Math.max(0, nx * H.x + ny * H.y + nz * H.z);
    const mat = layer.mat[i];
    if (mat === 2) {
      // Metal cromado: refleja un "cielo" claro arriba, una línea de horizonte muy oscura
      // y un "suelo" de tono medio abajo. Brillo especular blanco y pequeño.
      if (Math.pow(spec, 40) > 0.45) return SPEC;
      const up = 2 * nz * ny; // componente "hacia arriba" del vector reflejado
      const m = 0.3 * lit + 0.7 * up - (far ? 0.2 : 0);
      return m > 0.3 ? LIGHTC : m > 0.06 ? BASE : m > -0.22 ? DEEP : SHADOW;
    }
    let c: RGB = far
      ? (lit > 0.7 ? BASE : lit < 0.15 ? DEEP : SHADOW)
      : (lit > 0.7 ? LIGHTC : lit < 0.15 ? SHADOW : BASE);
    if (mat === 1 && Math.pow(spec, 24) > 0.55) c = SPEC; // plástico: brillo especular
    return c;
  };

  for (let y = 0; y < Hh; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let c: RGB | null = null;
      let alpha = 255;

      if (!filled(x, y)) {
        // Junto a lo que brilla no hay contorno oscuro: hay halo.
        const touchesDark = NB.some(([dx, dy]) => filled(x + dx, y + dy) && !isLight((y + dy) * W + x + dx));
        if (o.style !== "silueta" && touchesDark) c = OUT;
        else if (emitters.length) {
          const g = glowAt(x, y);
          if (g) { c = mix(g, [255, 255, 255], 0.15); alpha = 150; }
        }
        if (!c && o.style !== "silueta" && NB.some(([dx, dy]) => filled(x + dx, y + dy))) c = OUT;
      } else {
        if (hasSolid(i) && isLight(i)) {
          // Material Luz: no le afecta la luz de la escena; núcleo casi blanco y borde de su color.
          const ramp = ramps[solid.pal[i]];
          const core = -solid.n[i * 3 + 2] > 0.6;
          c = o.style === "lineart" ? ramp[3] : core ? mix(ramp[3], [255, 255, 255], 0.7) : mix(ramp[3], ramp[4], 0.3);
        } else if (hasSolid(i)) {
          if (o.style !== "silueta" && innerEdge(solid, x, y)) c = OUT;
          else if (o.style !== "lineart") {
            c = surface(solid, i);
            // Iluminación de las fuentes de luz cercanas (solo con sombreado), en dos niveles de pixel art.
            const L2 = shaded ? received(i, ox + x + 0.5, oy + y + 0.5) : null;
            if (L2) {
              if (L2.k > 0.55) c = mix(c, mix(L2.c, [255, 255, 255], 0.35), 0.6);
              else if (L2.k > 0.25) c = mix(c, L2.c, 0.38);
            }
          }
        }
        if (hasGlass(i)) {
          // Cristal: tinte translúcido, borde más opaco (efecto Fresnel) y brillo.
          const nz = glass.n[i * 3 + 2];
          const spec = Math.max(0, glass.n[i * 3] * H.x + glass.n[i * 3 + 1] * H.y + nz * H.z);
          const edge = innerEdge(glass, x, y);
          let g: RGB, a: number;
          if (Math.pow(spec, 30) > 0.5) { g = [255, 255, 255]; a = 0.95; }
          else if (edge) { g = OUT; a = 0.75; }
          // Tinte: el color propio del cristal (objetos) o el tono claro de la paleta.
          else { g = mix(glass.pal[i] ? ramps[glass.pal[i]][3] : LIGHTC, [255, 255, 255], 0.35); a = 0.3 + 0.45 * (1 - Math.abs(nz)); }
          if (c) c = mix(c, g, a);
          else { c = g; alpha = Math.round(a * 255); }
        }
      }

      if (c) {
        const p = i * 4;
        data[p] = c[0]; data[p + 1] = c[1]; data[p + 2] = c[2]; data[p + 3] = alpha;
      }
    }
  }
  return { img, x: ox, y: oy };
}

/** Sprite completo del marco (resolution × resolution), para exportar. */
export function renderFrame(o: RenderOptions): ImageData {
  const out = new ImageData(o.resolution, o.resolution);
  const r = renderSprite(o);
  if (!r) return out;
  for (let y = 0; y < r.img.height; y++) {
    const src = y * r.img.width * 4;
    out.data.set(r.img.data.subarray(src, src + r.img.width * 4), ((r.y + y) * o.resolution + r.x) * 4);
  }
  return out;
}
