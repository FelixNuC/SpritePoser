// Equipo del maniquí: ropa, accesorios y armas.
// Todo se construye con las mismas primitivas que el cuerpo (cápsulas y esferas, con sección elíptica
// opcional) y se ancla a los huesos ya resueltos, así que sigue cualquier pose, giro y cámara.
// Las prendas son "carcasas" algo más gruesas que el hueso que cubren; el z-buffer oculta el cuerpo debajo.

import { BONE_BY_ID, apply, type BoneId, type Skeleton, type Vec3 } from "./model";
import type { MaterialId } from "./render";

export type ItemId =
  | "gorra" | "sombrero" | "casco" | "cinta"
  | "gabardina" | "tunica" | "chaqueta" | "chaleco" | "armadura" | "camiseta" | "sudadera" | "traje"
  | "baggy" | "vaqueros" | "pantalon" | "pantalon_corto" | "peto" | "falda"
  | "zapatillas" | "botas" | "zapatos"
  | "capa" | "mochila"
  | "cartuchera" | "bolso" | "gafas" | "bufanda" | "reloj" | "guantes" | "cinturon"
  | "katana" | "pistola" | "rifle" | "bate" | "mandoble" | "sable"
  | "llave" | "martillo" | "destornillador" | "linterna" | "hacha";

/** Hueco que ocupa cada objeto: en un mismo hueco solo cabe uno (salvo accesorios). */
export type Slot = "cabeza" | "torso" | "piernas" | "pies" | "espalda" | "accesorio" | "arma" | "herramienta";

export const SLOTS: { id: Slot; label: string }[] = [
  { id: "cabeza", label: "Cabeza" },
  { id: "torso", label: "Torso" },
  { id: "piernas", label: "Piernas" },
  { id: "pies", label: "Calzado" },
  { id: "espalda", label: "Espalda" },
  { id: "accesorio", label: "Accesorios" },
  { id: "arma", label: "Armas" },
  { id: "herramienta", label: "Herramientas" },
];
/** Armas y herramientas van en la mano derecha: solo puede llevarse una de ellas. */
const HAND_SLOTS: Slot[] = ["arma", "herramienta"];

/** color: el que el usuario puede cambiar; color2: detalles (cinturón, empuñadura…). */
export const ITEMS: { id: ItemId; label: string; slot: Slot; color: string; color2?: string }[] = [
  { id: "gorra", label: "Gorra", slot: "cabeza", color: "#c0392b" },
  { id: "sombrero", label: "Sombrero", slot: "cabeza", color: "#5b4632", color2: "#1f1a16" },
  { id: "casco", label: "Casco de obra", slot: "cabeza", color: "#f2b705", color2: "#c99200" },
  { id: "cinta", label: "Cinta", slot: "cabeza", color: "#d63a3a" },
  { id: "gabardina", label: "Gabardina", slot: "torso", color: "#b08d57", color2: "#5e4428" },
  { id: "tunica", label: "Túnica", slot: "torso", color: "#cfc4a2", color2: "#6b4a2b" },
  { id: "chaqueta", label: "Chaqueta", slot: "torso", color: "#3d5a80" },
  { id: "chaleco", label: "Chaleco", slot: "torso", color: "#8e5b3c" },
  { id: "armadura", label: "Armadura medieval", slot: "torso", color: "#a4abba", color2: "#1b1b24" },
  { id: "camiseta", label: "Camiseta", slot: "torso", color: "#e9e9ee" },
  { id: "sudadera", label: "Sudadera", slot: "torso", color: "#4b5563", color2: "#e5e7eb" },
  { id: "traje", label: "Traje", slot: "torso", color: "#262b36", color2: "#a3262a" },
  { id: "baggy", label: "Pantalón baggy", slot: "piernas", color: "#e8862a", color2: "#2e4a9e" },
  { id: "vaqueros", label: "Vaqueros", slot: "piernas", color: "#3b5b8c", color2: "#5a3a22" },
  { id: "pantalon", label: "Pantalón de vestir", slot: "piernas", color: "#2b303b", color2: "#121216" },
  { id: "pantalon_corto", label: "Pantalón corto", slot: "piernas", color: "#55704a" },
  { id: "peto", label: "Peto de trabajo", slot: "piernas", color: "#2f5f8f", color2: "#c9a23a" },
  { id: "falda", label: "Falda", slot: "piernas", color: "#7a3b69" },
  { id: "zapatillas", label: "Zapatillas", slot: "pies", color: "#f1f1f4", color2: "#d94f3a" },
  { id: "botas", label: "Botas", slot: "pies", color: "#5a3a22", color2: "#241710" },
  { id: "zapatos", label: "Zapatos", slot: "pies", color: "#2a1c14" },
  { id: "capa", label: "Capa", slot: "espalda", color: "#8e1b1b" },
  { id: "mochila", label: "Mochila", slot: "espalda", color: "#55703f", color2: "#2f3d25" },
  { id: "cartuchera", label: "Cartuchera", slot: "accesorio", color: "#5a3a22", color2: "#2b2b30" },
  { id: "bolso", label: "Bolso", slot: "accesorio", color: "#7d4e2d" },
  { id: "gafas", label: "Gafas de sol", slot: "accesorio", color: "#16161c" },
  { id: "bufanda", label: "Bufanda", slot: "accesorio", color: "#c0392b", color2: "#f0e6d2" },
  { id: "reloj", label: "Reloj", slot: "accesorio", color: "#2b2b30", color2: "#d9dde4" },
  { id: "guantes", label: "Guantes", slot: "accesorio", color: "#6b4a2b" },
  { id: "cinturon", label: "Cinturón de herramientas", slot: "accesorio", color: "#8a5a32", color2: "#3a2616" },
  { id: "katana", label: "Katana", slot: "arma", color: "#d5d9e2", color2: "#2a2420" },
  { id: "pistola", label: "Pistola", slot: "arma", color: "#2c2f36" },
  { id: "rifle", label: "Rifle", slot: "arma", color: "#2c2f36", color2: "#6b4a2b" },
  { id: "bate", label: "Bate de béisbol", slot: "arma", color: "#c49a6c" },
  { id: "mandoble", label: "Mandoble", slot: "arma", color: "#c9ced8", color2: "#4a3322" },
  // Espada láser: el color es el de la hoja (y el de la luz que emite).
  { id: "sable", label: "Espada láser", slot: "arma", color: "#46c8ff", color2: "#3a3d46" },
  // Herramientas: el color es el del mango.
  { id: "llave", label: "Llave inglesa", slot: "herramienta", color: "#c0392b" },
  { id: "martillo", label: "Martillo", slot: "herramienta", color: "#a8743f" },
  { id: "destornillador", label: "Destornillador", slot: "herramienta", color: "#e2b714", color2: "#1f1f24" },
  { id: "linterna", label: "Linterna", slot: "herramienta", color: "#fff1b8", color2: "#2c2f36" },
  { id: "hacha", label: "Hacha", slot: "herramienta", color: "#9a6a3a" },
];
export const ITEM_BY_ID = Object.fromEntries(ITEMS.map((i) => [i.id, i])) as Record<ItemId, (typeof ITEMS)[number]>;

export type Outfit = {
  items: ItemId[];
  colors: Partial<Record<ItemId, string>>;
  /** Pintar el equipo con la paleta del maniquí en lugar de sus colores propios. */
  usePalette: boolean;
};
export const emptyOutfit = (): Outfit => ({ items: [], colors: {}, usePalette: false });

/** Pone o quita un objeto; al ponerlo, sustituye al que ocupara su hueco (salvo accesorios). */
export function toggleItem(o: Outfit, id: ItemId): Outfit {
  if (o.items.includes(id)) return { ...o, items: o.items.filter((i) => i !== id) };
  const slot = ITEM_BY_ID[id].slot;
  const clash = (s: Slot) => s === slot || (HAND_SLOTS.includes(slot) && HAND_SLOTS.includes(s));
  const keep = slot === "accesorio" ? o.items : o.items.filter((i) => !clash(ITEM_BY_ID[i].slot));
  return { ...o, items: [...keep, id] };
}
export const equippedWeapon = (o: Outfit | undefined): ItemId | null =>
  o?.items.find((i) => ITEM_BY_ID[i].slot === "arma") ?? null;
export const equippedTool = (o: Outfit | undefined): ItemId | null =>
  o?.items.find((i) => ITEM_BY_ID[i].slot === "herramienta") ?? null;
/** Lo que lleva en la mano derecha (arma o herramienta). */
export const heldItem = (o: Outfit | undefined): ItemId | null => equippedWeapon(o) ?? equippedTool(o);

/** Atuendos completos: sustituyen todo lo que lleve puesto. */
export const OUTFITS: { id: string; label: string; items: ItemId[] }[] = [
  { id: "obrero", label: "Obrero", items: ["casco", "camiseta", "peto", "botas", "guantes", "cinturon", "llave"] },
  { id: "carpintero", label: "Carpintero", items: ["gorra", "camiseta", "vaqueros", "botas", "cinturon", "martillo"] },
  { id: "ejecutivo", label: "Ejecutivo", items: ["traje", "pantalon", "zapatos", "reloj", "gafas"] },
  { id: "deportista", label: "Deportista", items: ["cinta", "camiseta", "pantalon_corto", "zapatillas", "reloj"] },
  { id: "urbano", label: "Urbano", items: ["gorra", "sudadera", "baggy", "zapatillas", "mochila"] },
  { id: "vaquero", label: "Vaquero", items: ["sombrero", "chaleco", "vaqueros", "botas", "bufanda", "cartuchera", "pistola"] },
  { id: "explorador", label: "Explorador", items: ["sombrero", "gabardina", "vaqueros", "botas", "mochila", "linterna"] },
  { id: "lenador", label: "Leñador", items: ["gorra", "chaqueta", "vaqueros", "botas", "guantes", "hacha"] },
  { id: "invierno", label: "Invierno", items: ["sudadera", "vaqueros", "botas", "bufanda", "guantes"] },
  { id: "verano", label: "Verano", items: ["sombrero", "camiseta", "falda", "zapatillas", "gafas", "bolso"] },
  { id: "samurai", label: "Samurái", items: ["tunica", "baggy", "zapatos", "katana"] },
  { id: "caballero", label: "Caballero", items: ["armadura", "capa", "botas", "mandoble"] },
];
/** Pone un atuendo completo (respetando los colores elegidos antes). */
export const applyOutfit = (o: Outfit, id: string): Outfit => ({ ...o, items: [...(OUTFITS.find((x) => x.id === id)?.items ?? [])] });

/** Primitiva del equipo, en espacio de pantalla (píxeles del sprite). */
export type Prim = {
  a: Vec3; b: Vec3; r0: number; r1: number;
  color: string | null; // null = paleta del maniquí
  mat: MaterialId;
  /** Subgrupo para los contornos interiores: 0 torso, 1 brazo izq., 2 brazo der., 3 pierna izq., 4 pierna der., 5 otros, 6-7 pliegues. */
  sub: number;
  far: boolean;
  /** Grupo de contorno (único por objeto y zona). */
  group: number;
  /** Sección elíptica: radio r en `lat` y r·depth en `fwd` (ambos perpendiculares al eje). */
  ell?: { lat: Vec3; fwd: Vec3; depth: number };
};

// ---------- Vectores ----------
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mulV = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const norm = (a: Vec3): Vec3 => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
/** Suma de varios vectores escalados: comb(p, [v, k], …) = p + v·k + … */
const comb = (p: Vec3, ...terms: [Vec3, number][]) => terms.reduce((acc, [v, k]) => add(acc, mulV(v, k)), p);

const X: Vec3 = { x: 1, y: 0, z: 0 }, Y: Vec3 = { x: 0, y: 1, z: 0 }, Z: Vec3 = { x: 0, y: 0, z: 1 };

export function buildEquipment(sk: Skeleton, outfit: Outfit | undefined): Prim[] {
  const out: Prim[] = [];
  if (!outfit?.items.length) return out;
  const U = sk.scale; // píxeles por unidad (≈ altura del maniquí)
  const pad = U * 0.012; // holgura mínima de la ropa sobre el cuerpo
  const farLimit = sk.root.z + U * 0.03;

  const B = (id: BoneId) => sk.bones[id];
  const boneLen = (id: BoneId) => len(sub(B(id).end, B(id).start));
  const axis = (id: BoneId) => (boneLen(id) > 1e-6 ? norm(sub(B(id).end, B(id).start)) : apply(B(id).frame, X));
  const lat = (id: BoneId) => apply(B(id).frame, Y);
  const back = (id: BoneId) => apply(B(id).frame, Z); // hacia la espalda (el maniquí mira a -Z local)
  const rAt = (id: BoneId, t: number) => B(id).r0 + (B(id).r1 - B(id).r0) * t;
  const depthOf = (id: BoneId) => BONE_BY_ID[id].depth ?? 1;
  /** Punto del hueso: a lo largo (t), de lado (side, en radios) y hacia delante (fwdK, en radios). */
  const P = (id: BoneId, t: number, side = 0, fwdK = 0) => {
    const r = rAt(id, t);
    return comb(B(id).start, [axis(id), boneLen(id) * t], [lat(id), side * r], [back(id), -fwdK * r]);
  };
  const isFar = (a: Vec3, b: Vec3) => (a.z + b.z) / 2 > farLimit;
  const sideSub = (id: BoneId) => (id.endsWith("L") ? (id.includes("Arm") || id.startsWith("hand") || id.startsWith("clav") ? 1 : 3)
    : id.endsWith("R") ? (id.includes("Arm") || id.startsWith("hand") || id.startsWith("clav") ? 2 : 4) : 0);

  outfit.items.forEach((item, itemIdx) => {
    const def = ITEM_BY_ID[item];
    if (!def) return;
    const c1 = outfit.usePalette ? null : outfit.colors[item] ?? def.color;
    const c2 = outfit.usePalette ? null : def.color2 ?? c1;
    const push = (p: Omit<Prim, "sub" | "far" | "mat" | "color" | "group"> & Partial<Prim>) => {
      const q: Prim = { sub: 0, far: false, mat: "mate", color: c1, group: 0, ...p };
      q.group = 16 + itemIdx * 8 + q.sub;
      out.push(q);
    };

    /** Carcasa sobre un tramo de hueso (t0..t1), con el radio multiplicado por m. */
    const shell = (id: BoneId, t0: number, t1: number, m: number, extra: Partial<Prim> = {}) => {
      const a = P(id, t0), b = P(id, t1);
      const d = depthOf(id);
      const limb = sideSub(id) !== 0;
      push({
        a, b, r0: rAt(id, t0) * m + pad, r1: rAt(id, t1) * m + pad,
        sub: sideSub(id), far: limb && isFar(a, b),
        ell: d !== 1 ? { lat: lat(id), fwd: back(id), depth: d } : undefined,
        ...extra,
      });
    };
    /** Carcasa sobre los volúmenes añadidos (busto, glúteos, tripa, deltoides). */
    const shellVolumes = (which: ("bust" | "glutes" | "belly" | "delts")[], m: number, extra: Partial<Prim> = {}) => {
      if (which.includes("bust")) for (const v of sk.bust) push({ a: v.center, b: v.center, r0: v.r * m + pad, r1: v.r * m + pad, ...extra });
      if (which.includes("glutes")) for (const v of sk.glutes) push({ a: v.center, b: v.center, r0: v.r * m + pad, r1: v.r * m + pad, ...extra });
      for (const v of sk.extras) {
        const isDelt = v.part === "armL" || v.part === "armR";
        if ((isDelt && which.includes("delts")) || (!isDelt && which.includes("belly"))) {
          push({ a: v.center, b: v.end ?? v.center, r0: v.r * m + pad, r1: v.r * m + pad, sub: isDelt ? (v.part === "armL" ? 1 : 2) : 0, ...extra });
        }
      }
    };
    /** Banda alrededor de un hueso (cinturón, fajín, bajo de prenda): anillo de cápsulas finas sobre la sección elíptica. */
    const band = (id: BoneId, t: number, m: number, height: number, extra: Partial<Prim> = {}) => {
      const d = depthOf(id), n = 10;
      const pts = Array.from({ length: n }, (_, i) => {
        const th = (i / n) * Math.PI * 2;
        return P(id, t, m * Math.cos(th), m * d * Math.sin(th));
      });
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        push({ a, b, r0: U * height + 0.3, r1: U * height + 0.3, sub: sideSub(id), ...extra });
      }
    };
    const torso = (m: number, from = 0, extra: Partial<Prim> = {}) => {
      shell("spine", from, 1, m, extra);
      shell("chest", 0, 1, m, extra);
      shellVolumes(["bust", "belly"], m + 0.02, extra);
    };
    const sleeves = (upTo: number, foreTo: number, mU: number, mF: number, extra: Partial<Prim> = {}) => {
      for (const s of ["L", "R"] as const) {
        shell(`upperArm${s}`, 0, upTo, mU, extra);
        if (foreTo > 0) shell(`forearm${s}`, 0, foreTo, mF, extra);
      }
      shellVolumes(["delts"], mU, extra);
    };
    /** Ejes de la cabeza: radio, arriba, delante, lado y coronilla. */
    const headKit = () => {
      const h = "head" as BoneId;
      return { r: B(h).r0, up: axis(h), fwd: mulV(back(h), -1), side: lat(h), top: B(h).end };
    };
    /** Anillo de cápsulas finas alrededor del eje "up" (alas de sombrero, cintas). */
    const ringAround = (c: Vec3, up: Vec3, R: number, tube: number, extra: Partial<Prim> = {}, n = 14) => {
      const e1 = norm(cross(up, Math.abs(up.y) < 0.9 ? Y : X)), e2 = cross(up, e1);
      const pt = (i: number) => { const th = (i / n) * Math.PI * 2; return comb(c, [e1, Math.cos(th) * R], [e2, Math.sin(th) * R]); };
      for (let i = 0; i < n; i++) push({ a: pt(i), b: pt(i + 1), r0: tube + 0.25, r1: tube + 0.25, sub: 5, ...extra });
    };
    switch (item) {
      case "gorra": {
        const h = "head" as BoneId, hb = B(h), r = hb.r0;
        const up = axis(h), fwd = mulV(back(h), -1);
        const top = hb.end;
        push({ a: comb(top, [up, -0.8 * r]), b: comb(top, [up, -0.8 * r]), r0: 1.04 * r, r1: 1.04 * r, sub: 5 });
        const c = comb(top, [up, -r]);
        push({
          a: comb(c, [up, 0.06 * r], [fwd, 0.75 * r]), b: comb(c, [up, 0.0 * r], [fwd, 1.5 * r]), r0: 0.5 * r, r1: 0.48 * r, sub: 5,
          ell: { lat: lat(h), fwd: up, depth: 0.22 },
        });
        break;
      }
      case "gabardina":
        // El cuerpo de la gabardina es tela (cloth.ts); aquí solo mangas y cuello alzado.
        shell("neck", 0, 0.5, 1.55, { sub: 5 });
        sleeves(1, 0.9, 1.3, 1.42);
        break;
      case "tunica":
        // Cuerpo de tela (cloth.ts); mangas cortas y cinturón por encima.
        sleeves(0.45, 0, 1.32, 1);
        band("spine", 0.36, 1.26, 0.014, { color: c2, sub: 5 });
        break;
      case "chaqueta":
        // El tronco empieza alto: el extremo redondeado de la cápsula termina a la altura de la cadera.
        torso(1.13, 0.5);
        shell("neck", 0, 0.3, 1.35);
        sleeves(1, 0.88, 1.25, 1.32);
        band("spine", 0.2, 1.12, 0.016);
        break;
      case "chaleco":
        shell("spine", 0.55, 1, 1.1);
        shell("chest", 0, 0.95, 1.1);
        shellVolumes(["bust", "belly"], 1.12);
        band("spine", 0.28, 1.08, 0.012);
        break;
      case "armadura": {
        const metal: Partial<Prim> = { mat: "metal" };
        torso(1.18, 0, metal);
        shellVolumes(["glutes"], 1.15, metal);
        shell("neck", 0, 0.6, 1.45, metal);
        for (const s of ["L", "R"] as const) {
          const ua = `upperArm${s}` as BoneId, fa = `forearm${s}` as BoneId;
          const sb = s === "L" ? 1 : 2;
          // Hombrera
          const pa = P(ua, 0.06);
          push({ a: pa, b: pa, r0: B(ua).r0 * 1.75 + pad, r1: B(ua).r0 * 1.75 + pad, sub: sb, far: isFar(pa, pa), ...metal });
          shell(ua, 0.3, 1, 1.2, metal);
          const el = B(ua).end;
          push({ a: el, b: el, r0: B(ua).r1 * 1.5 + pad, r1: B(ua).r1 * 1.5 + pad, sub: sb, far: isFar(el, el), ...metal });
          shell(fa, 0.1, 1, 1.32, metal);
          shell(`hand${s}`, 0, 0.8, 1.3, metal);
          const th = `thigh${s}` as BoneId;
          shell(th, 0, 0.6, 1.2, metal);
          const kn = B(th).end;
          push({ a: kn, b: kn, r0: B(th).r1 * 1.45 + pad, r1: B(th).r1 * 1.45 + pad, sub: sb + 2, far: isFar(kn, kn), ...metal });
          shell(`shin${s}`, 0.1, 1, 1.25, metal);
          shell(`foot${s}`, 0, 1, 1.25, metal);
        }
        // Yelmo cerrado (gran yelmo): cilindro que baja hasta la barbilla, techo casi plano,
        // ranura de visión en cruz y una cresta central.
        const h = "head" as BoneId, r = B(h).r0, up = axis(h), fwd = mulV(back(h), -1), side = lat(h);
        const top = B(h).end, base = B(h).start;
        const R = r * 1.2;
        const bottom = comb(base, [up, r * 0.15]);
        const roof = comb(top, [up, -R * 0.8]);
        push({ a: bottom, b: roof, r0: R, r1: R * 0.98, sub: 5, ...metal });
        const eye = comb(top, [up, -r * 0.9]);
        const face = (u: number, l: number) => comb(eye, [up, u * r], [fwd, R * 0.97], [side, l * r]);
        push({ a: face(0, -0.72), b: face(0, 0.72), r0: r * 0.1, r1: r * 0.1, color: c2, sub: 5 });
        push({ a: face(-0.05, 0), b: face(-0.75, 0), r0: r * 0.07, r1: r * 0.07, color: c2, sub: 5 });
        // Cresta: de la frente a la nuca por encima del techo
        const crest = (k: number) => comb(top, [up, -R * 0.8 + R * Math.cos(k) * 0.98], [fwd, R * Math.sin(k) * 0.98]);
        for (let i = 0; i < 4; i++) {
          const a0 = (-0.9 + (1.8 * i) / 4), a1 = (-0.9 + (1.8 * (i + 1)) / 4);
          push({ a: crest(a0), b: crest(a1), r0: r * 0.09, r1: r * 0.09, sub: 5, ...metal });
        }
        break;
      }
      case "baggy": {
        // Pantalón de artes marciales: muy holgado en muslo y rodilla, con pliegues que se amontonan
        // hacia el tobillo, recogido con una banda. Cada pliegue alterna subgrupo para que se marque su borde.
        shell("spine", 0, 0.24, 1.3);
        shellVolumes(["glutes"], 1.26);
        for (const s of ["L", "R"] as const) {
          const th = `thigh${s}` as BoneId, sh = `shin${s}` as BoneId;
          const sb = s === "L" ? 3 : 4, alt = s === "L" ? 6 : 7;
          const zig = s === "L" ? -1 : 1;
          // Muslo: dos bolsas (cadera y por encima de la rodilla) ligeramente desplazadas.
          const t1 = [[-0.04, 0.45, 1.55, 1.7, 0.0], [0.42, 0.98, 1.72, 1.85, 0.12]] as const;
          t1.forEach(([a0, a1, m0, m1, off], i) => {
            const a = P(th, a0, off * zig, 0), b = P(th, a1, -off * zig, 0.08);
            push({ a, b, r0: rAt(th, a0) * m0 + pad, r1: rAt(th, a1) * m1 + pad, sub: i % 2 ? alt : sb, far: isFar(a, b) });
          });
          // Espinilla: pliegues que se van estrechando y apretando hacia el tobillo.
          const folds = [
            [0.0, 0.26, 2.1, 1.95, 0.1], [0.24, 0.46, 2.0, 1.9, -0.14], [0.44, 0.62, 1.95, 1.75, 0.12],
            [0.6, 0.73, 1.8, 1.6, -0.1], [0.71, 0.8, 1.65, 1.45, 0.08], [0.78, 0.86, 1.5, 1.3, -0.06],
          ] as const;
          folds.forEach(([a0, a1, m0, m1, off], i) => {
            const a = P(sh, a0, off * zig, 0.05), b = P(sh, a1, -off * zig * 0.5, 0.05);
            push({ a, b, r0: B(sh).r0 * m0 + pad, r1: B(sh).r0 * m1 * (1 - a1 * 0.25) + pad, sub: i % 2 ? alt : sb, far: isFar(a, b) });
          });
          band(sh, 0.9, 1.25, 0.014, { color: c2, sub: sb }); // banda del tobillo
        }
        band("spine", 0.36, 1.32, 0.018, { color: c2, sub: 5 }); // fajín
        band("spine", 0.44, 1.28, 0.014, { color: c2, sub: 5 });
        break;
      }
      case "capa":
        // La capa es tela (cloth.ts). Aquí solo el broche del cuello.
        for (const sd of [-1, 1]) {
          const q = P("chest", 1.02, sd * 0.42, depthOf("chest") * 0.6);
          push({ a: q, b: q, r0: U * 0.014 + 0.3, r1: U * 0.014 + 0.3, color: "#c9a23a", mat: "metal", sub: 5 });
        }
        break;
      case "mochila": {
        // Mochila: bloque redondeado a la espalda, separado del cuerpo según su grosor real.
        const ch = "chest" as BoneId, sp = "spine" as BoneId;
        const d = depthOf(ch), rMax = Math.max(B(ch).r0, B(ch).r1);
        const thick = rMax * 0.42, w = rMax * 0.5;
        const backOff = rMax * d + thick + pad * 2; // del eje del pecho a la cara trasera + medio grosor
        const bk = back(ch), up = axis(ch), sd = lat(ch);
        const at = (t: number, l: number, extraBack = 0) => comb(B(ch).start, [up, boneLen(ch) * t], [bk, backOff + extraBack], [sd, l]);
        // Cuerpo: dos columnas redondeadas lado a lado (aspecto de caja) y bolsillo inferior.
        for (const l of [-w * 0.45, w * 0.45]) {
          push({ a: at(0.12, l), b: at(0.72, l), r0: w * 0.62, r1: w * 0.6, ell: { lat: sd, fwd: bk, depth: thick / (w * 0.62) } });
        }
        push({ a: at(0.1, -w * 0.3, thick * 0.55), b: at(0.1, w * 0.3, thick * 0.55), r0: w * 0.35, r1: w * 0.35, color: c2, sub: 5 });
        // Tapa superior
        push({ a: at(0.74, -w * 0.5, -thick * 0.05), b: at(0.74, w * 0.5, -thick * 0.05), r0: thick * 0.75, r1: thick * 0.75, color: c2, sub: 5 });
        // Correas: de la tapa, por encima del hombro, y bajando por delante del pecho.
        const sr = U * 0.009 + 0.25;
        for (const sg of [-1, 1]) {
          const lat0 = B(ch).r1 * 0.48 * sg;
          const front = (t: number, k: number) => {
            const r = rAt(ch, t);
            return comb(B(ch).start, [up, boneLen(ch) * t], [sd, r * k * sg], [bk, -(r * d * Math.sqrt(Math.max(0, 1 - k * k)) + pad * 2.2)]);
          };
          const overShoulder = comb(B(ch).end, [sd, lat0], [up, B(ch).r1 * 0.55], [bk, B(ch).r1 * d * 0.1]);
          const pts = [at(0.74, lat0 * 0.9), overShoulder, front(0.82, 0.5), front(0.4, 0.58), front(0.05, 0.72)];
          for (let i = 0; i < pts.length - 1; i++) push({ a: pts[i], b: pts[i + 1], r0: sr, r1: sr, color: c2, sub: 5 });
          // Correa inferior: del bajo de la mochila al costado
          push({ a: at(0.1, w * 0.8 * sg, -thick * 0.6), b: comb(B(sp).end, [sd, rAt(sp, 1) * 1.02 * sg], [bk, 0]), r0: sr, r1: sr, color: c2, sub: 5 });
        }
        break;
      }
      case "bolso": {
        const d = depthOf("chest"), ds = depthOf("spine");
        const pts = [
          P("chest", 0.98, -0.5, -0.05), P("chest", 0.55, -0.05, d + 0.08),
          P("spine", 0.6, 0.55, ds * 0.83 + 0.08), P("spine", 0.08, 0.98, 0.25),
        ];
        for (let i = 0; i < pts.length - 1; i++) push({ a: pts[i], b: pts[i + 1], r0: U * 0.009 + 0.2, r1: U * 0.009 + 0.2, sub: 5 });
        push({
          a: P("spine", -0.05, 1.35, 0.3), b: P("spine", 0.22, 1.35, 0.3), r0: B("spine").r0 * 0.55, r1: B("spine").r0 * 0.52,
          sub: 5, ell: { lat: back("spine"), fwd: lat("spine"), depth: 0.5 },
        });
        break;
      }
      case "cartuchera": {
        band("spine", 0.18, 1.16, 0.012);
        const th = "thighR" as BoneId;
        push({
          a: P(th, 0.02, 1.15, 0), b: P(th, 0.42, 1.12, 0), r0: B(th).r0 * 0.32, r1: B(th).r0 * 0.26, sub: 4,
          ell: { lat: back(th), fwd: lat(th), depth: 0.55 },
        });
        push({ a: P(th, 0.04, 1.15, -0.1), b: P(th, -0.1, 1.15, -0.4), r0: B(th).r0 * 0.16, r1: B(th).r0 * 0.16, color: c2, sub: 5 });
        break;
      }
      // ---------- Cabeza ----------
      case "sombrero": {
        const { r, up, top } = headKit();
        // Copa (algo hundida por arriba) + ala ancha hecha de anillos concéntricos + cinta.
        push({ a: comb(top, [up, -0.75 * r]), b: comb(top, [up, 0.32 * r]), r0: 1.04 * r, r1: 0.84 * r, sub: 5 });
        ringAround(comb(top, [up, -0.55 * r]), up, 1.06 * r, 0.13 * r, { color: c2, sub: 6 });
        for (const R of [1.2, 1.42, 1.64]) ringAround(comb(top, [up, -0.68 * r]), up, R * r, 0.12 * r, { sub: 5 });
        break;
      }
      case "casco": {
        const { r, up, fwd, top, side } = headKit();
        // Casco de obra: cúpula, cresta central, reborde todo alrededor y visera corta delante.
        push({ a: comb(top, [up, -0.78 * r]), b: comb(top, [up, -0.78 * r]), r0: 1.12 * r, r1: 1.12 * r, sub: 5, mat: "plastico" });
        const crest = (k: number) => comb(top, [up, -0.78 * r + 1.12 * r * Math.cos(k)], [fwd, 1.12 * r * Math.sin(k)]);
        for (let i = 0; i < 4; i++) push({ a: crest(-1 + (2 * i) / 4), b: crest(-1 + (2 * (i + 1)) / 4), r0: 0.14 * r, r1: 0.14 * r, color: c2, sub: 6, mat: "plastico" });
        ringAround(comb(top, [up, -1.12 * r]), up, 1.12 * r, 0.12 * r, { sub: 6, mat: "plastico" });
        const c = comb(top, [up, -1.12 * r]);
        push({ a: comb(c, [fwd, 0.9 * r]), b: comb(c, [fwd, 1.35 * r], [up, -0.08 * r]), r0: 0.55 * r, r1: 0.5 * r, sub: 5, mat: "plastico",
          ell: { lat: side, fwd: up, depth: 0.2 } });
        break;
      }
      case "cinta": {
        const { r, up, fwd, top } = headKit();
        ringAround(comb(top, [up, -1.25 * r]), up, 0.96 * r, 0.14 * r, { sub: 5 });
        // Nudo y cintas sueltas detrás.
        const k = comb(top, [up, -1.25 * r], [fwd, -0.98 * r]);
        push({ a: k, b: k, r0: 0.2 * r, r1: 0.2 * r, sub: 6 });
        for (const s of [-1, 1]) push({ a: k, b: comb(k, [fwd, -0.35 * r], [up, -0.9 * r], [lat("head"), 0.25 * r * s]), r0: 0.12 * r, r1: 0.09 * r, sub: 6 });
        break;
      }
      // ---------- Torso ----------
      case "camiseta":
        torso(1.1, 0.3);
        sleeves(0.42, 0, 1.26, 1);
        band("spine", 0.3, 1.1, 0.008);
        break;
      case "sudadera": {
        torso(1.18, 0.12);
        sleeves(1, 0.9, 1.32, 1.44);
        band("spine", 0.14, 1.18, 0.014, { sub: 6 });
        for (const s of ["L", "R"] as const) band(`forearm${s}`, 0.9, 1.44, 0.012, { sub: s === "L" ? 1 : 2 });
        // Capucha recogida a la espalda, cordones y bolsillo canguro delante.
        const d = depthOf("chest"), ds = depthOf("spine");
        push({ a: P("chest", 0.98, -0.6, -d * 0.95), b: P("chest", 0.98, 0.6, -d * 0.95), r0: rAt("chest", 1) * 0.42, r1: rAt("chest", 1) * 0.42, sub: 5 });
        for (const s of [-1, 1]) push({ a: P("chest", 0.96, 0.2 * s, d * 1.2), b: P("chest", 0.72, 0.22 * s, d * 1.26), r0: U * 0.005 + 0.2, r1: U * 0.005 + 0.2, color: c2, sub: 5 });
        push({ a: P("spine", 0.42, -0.5, ds * 1.24), b: P("spine", 0.42, 0.5, ds * 1.24), r0: rAt("spine", 0.42) * 0.3, r1: rAt("spine", 0.42) * 0.3, sub: 6,
          ell: { lat: axis("spine"), fwd: back("spine"), depth: 0.3 } });
        break;
      }
      case "traje": {
        torso(1.13, 0.1);
        sleeves(1, 0.93, 1.26, 1.32);
        band("spine", 0.12, 1.13, 0.01);
        // Camisa (cuello en V), corbata y botones.
        const d = depthOf("chest") * 1.2;
        for (const s of [-1, 1]) push({ a: P("chest", 1.0, 0.36 * s, d * 0.92), b: P("chest", 0.58, 0.02 * s, d), r0: U * 0.009, r1: U * 0.006, color: "#f2f2f2", sub: 6 });
        push({ a: P("chest", 0.97, 0, d), b: P("chest", 0.92, 0, d), r0: U * 0.011, r1: U * 0.011, color: c2, sub: 7 });
        push({ a: P("chest", 0.92, 0, d * 1.02), b: P("chest", 0.42, 0, d * 1.06), r0: U * 0.008, r1: U * 0.012, color: c2, sub: 7 });
        for (const t of [0.12, 0.3]) { const q = P("chest", t, 0, d * 0.98); push({ a: q, b: q, r0: U * 0.006, r1: U * 0.006, color: "#111116", sub: 5 }); }
        break;
      }
      // ---------- Piernas ----------
      case "vaqueros":
      case "pantalon":
      case "peto":
      case "pantalon_corto": {
        const short = item === "pantalon_corto";
        shell("spine", 0, 0.26, 1.2);
        shellVolumes(["glutes"], 1.1);
        for (const s of ["L", "R"] as const) {
          if (short) shell(`thigh${s}`, 0, 0.58, 1.32);
          else { shell(`thigh${s}`, 0, 1, 1.13); shell(`shin${s}`, 0, 0.94, 1.2); }
        }
        if (item !== "peto") {
          band("spine", 0.3, 1.2, 0.012, { color: short ? c1 : c2, sub: 5 });
          if (item === "vaqueros") { const q = P("spine", 0.3, 0, depthOf("spine") * 1.32); push({ a: q, b: q, r0: U * 0.011, r1: U * 0.011, color: "#c9a23a", mat: "metal", sub: 6 }); }
        }
        if (item === "peto") {
          // Peto: pechera delante, tirantes por encima de los hombros y botones metálicos.
          // Va por encima de camisetas y camisas (se separa algo más del cuerpo que ellas).
          const d = depthOf("chest");
          shellVolumes(["bust"], 1.18);
          push({ a: P("chest", 0.0, 0, d * 1.3), b: P("chest", 0.56, 0, d * 1.34), r0: rAt("chest", 0) * 0.62, r1: rAt("chest", 0.56) * 0.5, sub: 0,
            ell: { lat: lat("chest"), fwd: back("chest"), depth: 0.22 } });
          shell("spine", 0.2, 0.75, 1.2);
          for (const s of [-1, 1]) {
            const pts = [P("chest", 0.56, 0.42 * s, d * 1.34), P("chest", 1.06, 0.5 * s, 0.1), P("chest", 0.45, 0.3 * s, -d * 1.32)];
            for (let i = 0; i < 2; i++) push({ a: pts[i], b: pts[i + 1], r0: U * 0.008 + 0.2, r1: U * 0.008 + 0.2, sub: 5 });
            push({ a: pts[0], b: pts[0], r0: U * 0.009, r1: U * 0.009, color: c2, mat: "metal", sub: 6 });
          }
        }
        break;
      }
      case "falda":
        // El vuelo es tela (cloth.ts); aquí solo la cinturilla.
        band("spine", 0.3, 1.2, 0.012, { sub: 5 });
        break;
      // ---------- Calzado ----------
      case "zapatillas":
      case "botas":
      case "zapatos":
        for (const s of ["L", "R"] as const) {
          const f = `foot${s}` as BoneId, sb = s === "L" ? 3 : 4;
          const soleR = (t: number) => rAt(f, Math.max(0, Math.min(1, t)));
          if (item === "botas") {
            shell(`shin${s}`, 0.6, 1, 1.32, { sub: sb });
            band(`shin${s}`, 0.62, 1.34, 0.01, { color: c2, sub: sb });
          }
          shell(f, -0.3, 1.12, item === "zapatos" ? 1.18 : 1.3, { sub: sb, ...(item === "zapatos" ? { mat: "plastico" as const } : {}) });
          // Suela (el eje "atrás" del pie apunta hacia el suelo).
          const a = P(f, -0.35, 0, -0.62), b = P(f, 1.12, 0, -0.5);
          push({ a, b, r0: soleR(0) * 0.78, r1: soleR(1) * 0.85, color: item === "zapatos" ? "#141010" : c2, sub: sb + 3, far: isFar(a, b) });
          if (item === "zapatillas") {
            // Cordones
            for (const t of [0.35, 0.6]) { const q = P(f, t, 0, 1.25); push({ a: q, b: q, r0: U * 0.005 + 0.2, r1: U * 0.005 + 0.2, color: c2, sub: sb, far: isFar(q, q) }); }
          }
        }
        break;
      // ---------- Accesorios ----------
      case "gafas": {
        const { r, up, fwd, top, side } = headKit();
        const eye = comb(top, [up, -1.12 * r]);
        const lens = (s: number) => comb(eye, [fwd, 0.86 * r], [side, 0.36 * r * s]);
        for (const s of [-1, 1]) {
          push({ a: lens(s), b: lens(s), r0: 0.24 * r, r1: 0.24 * r, sub: 5, mat: "plastico" });
          push({ a: comb(eye, [fwd, 0.6 * r], [side, 0.86 * r * s]), b: comb(eye, [fwd, -0.15 * r], [side, 0.98 * r * s]), r0: 0.07 * r, r1: 0.07 * r, sub: 5 });
        }
        push({ a: lens(-1), b: lens(1), r0: 0.08 * r, r1: 0.08 * r, sub: 5 });
        break;
      }
      case "bufanda": {
        band("neck", 0.4, 1.75, 0.02, { sub: 5 });
        band("neck", 0.05, 1.95, 0.018, { sub: 6 });
        const d = depthOf("chest");
        const a = P("chest", 0.98, 0.34, d * 1.15), b = P("chest", 0.55, 0.42, d * 1.25);
        push({ a, b, r0: U * 0.02, r1: U * 0.018, sub: 5 });
        push({ a: b, b: comb(b, [axis("chest"), -U * 0.012]), r0: U * 0.019, r1: U * 0.019, color: c2, sub: 6 });
        break;
      }
      case "reloj": {
        const fa = "forearmL" as BoneId;
        band(fa, 0.88, 1.16, 0.007, { sub: 1 });
        const q = P(fa, 0.88, 0, 1.2);
        push({ a: q, b: q, r0: U * 0.012, r1: U * 0.012, color: c2, mat: "metal", sub: 1, far: isFar(q, q) });
        break;
      }
      case "guantes":
        for (const s of ["L", "R"] as const) {
          const sb = s === "L" ? 1 : 2;
          shell(`hand${s}`, -0.05, 1.02, 1.24, { sub: sb });
          band(`forearm${s}`, 0.95, 1.26, 0.012, { sub: sb });
        }
        break;
      case "cinturon": {
        // Cinturón de herramientas: correa, dos bolsas a los lados y un destornillador asomando.
        band("spine", 0.2, 1.22, 0.016, { sub: 5 });
        const sp = "spine" as BoneId;
        for (const s of [-1, 1]) {
          const a = P(sp, 0.14, 1.12 * s, 0.3), b = P(sp, -0.12, 1.14 * s, 0.32);
          push({ a, b, r0: rAt(sp, 0) * 0.34, r1: rAt(sp, 0) * 0.3, sub: 6, ell: { lat: back(sp), fwd: lat(sp), depth: 0.55 } });
          push({ a: P(sp, 0.16, 1.14 * s, 0.32), b: P(sp, 0.1, 1.2 * s, 0.5), r0: rAt(sp, 0) * 0.2, r1: rAt(sp, 0) * 0.16, color: c2, sub: 5 });
        }
        push({ a: P(sp, 0.14, -1.05, 0.45), b: P(sp, 0.34, -1.02, 0.5), r0: U * 0.006, r1: U * 0.006, color: "#e2b714", sub: 5 });
        break;
      }
      default:
        weapon(item);
    }

    /** Armas: en la mano derecha. Ejes de la mano: X = hacia los nudillos, -Z = lado del pulgar. */
    function weapon(id: ItemId) {
      const h = "handR" as BoneId;
      const Xh = axis(h), thumb = mulV(back(h), -1), Yh = lat(h);
      const G = P(h, 0.5);
      const u = (k: number) => U * k;
      // Espadas y bate salen del puño por el lado del pulgar; pistola y rifle apuntan hacia los nudillos.
      const tilt = 12 * Math.PI / 180;
      const Dfist = norm(comb({ x: 0, y: 0, z: 0 }, [thumb, Math.cos(tilt)], [Xh, Math.sin(tilt)]));
      const at = (D: Vec3, k: number, o: Vec3 = G) => comb(o, [D, u(k)]);
      const blade: Partial<Prim> = { mat: "metal", sub: 5 };
      const steel = "#9aa1ad";
      /** Dirección "hacia delante" del puño (nudillos), perpendicular al mango D. */
      const fore = (D: Vec3) => norm(comb(Xh, [D, -(Xh.x * D.x + Xh.y * D.y + Xh.z * D.z)]));
      switch (id) {
        case "katana": {
          const D = Dfist, edge = norm(cross(D, Yh));
          push({ a: at(D, -0.09), b: at(D, 0.06), r0: u(0.011), r1: u(0.011), color: c2, sub: 5 });
          push({ a: at(D, 0.064), b: at(D, 0.07), r0: u(0.024), r1: u(0.024), color: "#8a7a3a", mat: "metal", sub: 5 });
          push({ a: at(D, 0.075), b: at(comb(D, [edge, -0.06]), 0.5), r0: u(0.0095), r1: u(0.006), color: c1, ...blade,
            ell: { lat: edge, fwd: Yh, depth: 0.35 } });
          break;
        }
        case "mandoble": {
          const D = Dfist, flat = norm(cross(D, Yh));
          push({ a: at(D, -0.135), b: at(D, -0.135), r0: u(0.02), r1: u(0.02), color: c1, mat: "metal", sub: 5 });
          push({ a: at(D, -0.12), b: at(D, 0.06), r0: u(0.012), r1: u(0.012), color: c2, sub: 5 });
          const g = at(D, 0.07);
          push({ a: comb(g, [Yh, -u(0.1)]), b: comb(g, [Yh, u(0.1)]), r0: u(0.012), r1: u(0.012), color: c1, mat: "metal", sub: 5 });
          push({ a: at(D, 0.08), b: at(D, 0.78), r0: u(0.022), r1: u(0.01), color: c1, ...blade,
            ell: { lat: Yh, fwd: flat, depth: 0.28 } });
          break;
        }
        case "sable": {
          // Empuñadura metálica con anillas y botón; la hoja es de luz (material Luz, emite con su color).
          const D = Dfist;
          push({ a: at(D, -0.085), b: at(D, 0.055), r0: u(0.0115), r1: u(0.0115), color: "#b9bec8", mat: "metal", sub: 5 });
          for (const k of [-0.06, -0.035, -0.01]) push({ a: at(D, k), b: at(D, k + 0.012), r0: u(0.0128), r1: u(0.0128), color: c2, sub: 5 });
          push({ a: at(D, 0.055), b: at(D, 0.066), r0: u(0.014), r1: u(0.014), color: c2, mat: "metal", sub: 5 });
          push({ a: comb(at(D, 0.02), [Yh, u(0.011)]), b: comb(at(D, 0.02), [Yh, u(0.011)]), r0: u(0.004), r1: u(0.004), color: "#d33", sub: 5 });
          push({ a: at(D, 0.07), b: at(D, 0.6), r0: u(0.0105), r1: u(0.0095), color: c1, mat: "luz", sub: 5 });
          break;
        }
        // ---------- Herramientas (salen del puño por el lado del pulgar) ----------
        case "llave": {
          const D = Dfist, f = fore(D);
          push({ a: at(D, -0.075), b: at(D, 0.05), r0: u(0.012), r1: u(0.011), sub: 5, mat: "plastico" });
          push({ a: at(D, 0.05), b: at(D, 0.17), r0: u(0.008), r1: u(0.009), color: steel, mat: "metal", sub: 5, ell: { lat: f, fwd: Yh, depth: 0.5 } });
          push({ a: at(D, 0.185), b: at(D, 0.185), r0: u(0.02), r1: u(0.02), color: steel, mat: "metal", sub: 5 });
          for (const s of [-1, 1]) push({ a: comb(at(D, 0.19), [f, u(0.014) * s]), b: comb(at(D, 0.228), [f, u(0.015) * s]), r0: u(0.0075), r1: u(0.007), color: steel, mat: "metal", sub: 5 });
          break;
        }
        case "martillo": {
          const D = Dfist, f = fore(D), h = at(D, 0.2);
          push({ a: at(D, -0.08), b: at(D, 0.205), r0: u(0.0105), r1: u(0.009), sub: 5 });
          push({ a: comb(h, [f, -u(0.035)]), b: comb(h, [f, u(0.05)]), r0: u(0.013), r1: u(0.017), color: steel, mat: "metal", sub: 5 });
          // Orejas para sacar clavos, curvadas hacia el mango.
          push({ a: comb(h, [f, -u(0.035)]), b: comb(at(D, 0.175), [f, -u(0.06)]), r0: u(0.009), r1: u(0.006), color: steel, mat: "metal", sub: 5 });
          break;
        }
        case "destornillador": {
          const D = Dfist;
          push({ a: at(D, -0.055), b: at(D, 0.055), r0: u(0.014), r1: u(0.013), sub: 5, mat: "plastico" });
          push({ a: at(D, 0.055), b: at(D, 0.068), r0: u(0.009), r1: u(0.008), color: c2, sub: 5, mat: "plastico" });
          push({ a: at(D, 0.068), b: at(D, 0.185), r0: u(0.0038), r1: u(0.0032), color: steel, mat: "metal", sub: 5 });
          break;
        }
        case "linterna": {
          // El color es el de la luz: la lente es de material Luz e ilumina alrededor.
          const D = Dfist;
          push({ a: at(D, -0.065), b: at(D, 0.09), r0: u(0.012), r1: u(0.012), color: c2, mat: "metal", sub: 5 });
          push({ a: at(D, 0.09), b: at(D, 0.122), r0: u(0.013), r1: u(0.018), color: c2, mat: "metal", sub: 5 });
          push({ a: at(D, 0.126), b: at(D, 0.126), r0: u(0.014), r1: u(0.014), color: c1, mat: "luz", sub: 5 });
          break;
        }
        case "hacha": {
          const D = Dfist, f = fore(D);
          push({ a: at(D, -0.1), b: at(D, 0.4), r0: u(0.0105), r1: u(0.01), sub: 5 });
          const h = at(D, 0.36);
          push({ a: comb(h, [f, u(0.012)]), b: comb(h, [f, u(0.075)]), r0: u(0.022), r1: u(0.044), color: steel, mat: "metal", sub: 5,
            ell: { lat: D, fwd: Yh, depth: 0.22 } });
          push({ a: comb(h, [f, -u(0.012)]), b: comb(h, [f, -u(0.028)]), r0: u(0.014), r1: u(0.013), color: steel, mat: "metal", sub: 5 });
          break;
        }
        case "bate": {
          const D = Dfist;
          push({ a: at(D, -0.075), b: at(D, -0.075), r0: u(0.015), r1: u(0.015), sub: 5 });
          push({ a: at(D, -0.07), b: at(D, 0.52), r0: u(0.011), r1: u(0.025), sub: 5 });
          break;
        }
        case "pistola": {
          const D = Xh, top = comb(G, [thumb, u(0.03)]);
          push({ a: at(D, -0.03, top), b: at(D, 0.12, top), r0: u(0.016), r1: u(0.015), mat: "plastico", sub: 5 });
          push({ a: comb(G, [thumb, u(0.02)], [D, -u(0.015)]), b: comb(G, [thumb, -u(0.035)], [D, -u(0.035)]), r0: u(0.013), r1: u(0.013), mat: "plastico", sub: 5 });
          break;
        }
        case "rifle": {
          const D = Xh, top = comb(G, [thumb, u(0.035)]);
          push({ a: at(D, -0.04, top), b: at(D, 0.24, top), r0: u(0.02), r1: u(0.018), mat: "plastico", sub: 5 });
          push({ a: at(D, -0.04, comb(G, [thumb, u(0.025)])), b: at(D, -0.2, comb(G, [thumb, u(0.0)])), r0: u(0.02), r1: u(0.027), color: c2, sub: 5 });
          push({ a: at(D, 0.22, comb(G, [thumb, u(0.042)])), b: at(D, 0.58, comb(G, [thumb, u(0.042)])), r0: u(0.008), r1: u(0.007), mat: "metal", sub: 5 });
          push({ a: at(D, 0.1, comb(G, [thumb, u(0.02)])), b: at(D, 0.12, comb(G, [thumb, -u(0.06)])), r0: u(0.012), r1: u(0.011), mat: "plastico", sub: 5 });
          break;
        }
      }
    }
  });
  return out;
}
