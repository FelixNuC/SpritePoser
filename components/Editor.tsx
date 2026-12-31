"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BONES, BONE_BY_ID, POSE_PRESETS, PRESETS, SIZE_GROUPS,
  type BodySettings, type BoneId, type Camera, type Orientation, type Pose, type PosePresetId, type PresetId, type Vec3,
  clampPose, defaultBody, defaultCamera, defaultPose, facingSide, feetBottom, jointLimits, legLengthPx, mirrorPose as mirror, normAngle,
  presetAngles, projectPoint, rotateToward, solve, tumble, viewToWorld, worldToView,
} from "@/lib/mannequin/model";
import { constrainStep } from "@/lib/mannequin/collision";
import {
  HAND_BONE_BY_ID, HAND_HANDLES, HAND_POSES, clampHand, constrainHandStep, defaultHandPlacement, defaultHandPose, defaultHandSettings,
  dragAxes, fingerChain, handPreset, rotateHandToward, solveHand, type HandBoneId, type HandPose, type HandPoseId, type HandSettings,
} from "@/lib/mannequin/hand";
import {
  ANIMATED, PROPS, PROP_BY_ID, PROP_CATEGORIES, PUDDLE_THICK, defaultPropPlacement, defaultPropSettings, emptySpill, liquidUp, propScale,
  liquidWaves, restAnim, stepAnim, type PropAnim, type PropId, type PropSettings, type Spill,
} from "@/lib/mannequin/props";
import { capacity, fullVolume, lowestRim, rimCrest, vesselProfile } from "@/lib/mannequin/liquid";
import { apply as applyM, orientMatrix } from "@/lib/mannequin/model";
import {
  CREATURES, CREATURE_BY_ID, boneLimit, clampCreature, creatureBottom, creatureChain, creatureHandles, creaturePreset, defaultCreaturePlacement,
  defaultCreatureSettings, restCreaturePose, rotateCreatureToward, solveCreature,
  type CreatureId, type CreaturePose, type CreatureSettings,
} from "@/lib/mannequin/creature";
import type { Subject } from "@/lib/mannequin/render";

/** Tipo de modelo que se edita. */
type Kind = "humano" | "mano" | "criatura" | "objeto";
const KINDS: { id: Kind; label: string }[] = [
  { id: "humano", label: "Humano" },
  { id: "mano", label: "Mano" },
  { id: "criatura", label: "Criatura" },
  { id: "objeto", label: "Objeto" },
];
/** Estado que guarda el historial (deshacer/rehacer). */
type Snap = { pose: Pose; hand: HandPose; creature?: { id: CreatureId; pose: CreaturePose } };
const CREATURE_CATS: { id: string; label: string }[] = [
  { id: "animales", label: "Animales" }, { id: "fantasia", label: "Fantasía" }, { id: "maquinas", label: "Máquinas" },
];
import {
  DEFAULT_LIGHT, LIMIT_OPTIONS, PALETTES, SHADER_PRESETS, STYLES, defaultEmission, defaultMaterials, renderFrame, renderSprite, shaderPreset,
  type DitherMode, type LimitPalette, type OutlineMode, type Shader, type StyleId,
} from "@/lib/mannequin/render";
import LeftPanel from "@/components/LeftPanel";
import { emptyOutfit, equippedInstrument, type ItemId, type Outfit } from "@/lib/mannequin/equipment";
import { clothPositions, isCloth, rigFor, simStep, toLocal } from "@/lib/mannequin/cloth";

const RESOLUTIONS = [16, 24, 32, 48, 64, 96, 128, 256];
/** Vistas de cámara predefinidas (giro y elevación, en grados). */
const CAMERA_VIEWS: { label: string; yaw: number; pitch: number; title: string }[] = [
  { label: "Frente", yaw: 0, pitch: 0, title: "De frente, a la altura de los ojos" },
  { label: "3/4", yaw: 45, pitch: 0, title: "Tres cuartos" },
  { label: "Perfil", yaw: 90, pitch: 0, title: "De lado" },
  { label: "Espalda", yaw: 180, pitch: 0, title: "Desde detrás" },
  { label: "Picado", yaw: 0, pitch: 30, title: "Desde arriba, inclinada (vista típica de juegos)" },
  { label: "Cenital", yaw: 0, pitch: 90, title: "Desde arriba del todo" },
];

// Hueso inferior -> hueso superior de cada cadena IK.
const IK_CHAINS: Partial<Record<BoneId, BoneId>> = {
  forearmL: "upperArmL", forearmR: "upperArmR", shinL: "thighL", shinR: "thighR",
};

// Direcciones rápidas (giro en grados).
const DIRECTIONS: { deg: number; label: string; name: string }[] = [
  { deg: 0, label: "↓", name: "Frente" },
  { deg: 45, label: "↘", name: "3/4 derecha" },
  { deg: 90, label: "→", name: "Perfil derecho" },
  { deg: 135, label: "↗", name: "3/4 espalda derecha" },
  { deg: 180, label: "↑", name: "Espalda" },
  { deg: -135, label: "↖", name: "3/4 espalda izquierda" },
  { deg: -90, label: "←", name: "Perfil izquierdo" },
  { deg: -45, label: "↙", name: "3/4 izquierda" },
];

// Posturas rápidas (rotación en el plano, en grados).
const POSTURES: { deg: number; label: string; name: string }[] = [
  { deg: 0, label: "De pie", name: "De pie" },
  { deg: -90, label: "Tumbado ←", name: "Tumbado, cabeza a la izquierda" },
  { deg: 90, label: "Tumbado →", name: "Tumbado, cabeza a la derecha" },
  { deg: 180, label: "Invertido", name: "Cabeza abajo" },
];

const PELVIS_RING = 13; // radio en px de pantalla del anillo de la pelvis

type View = { zoom: number; panX: number; panY: number };
type Drag =
  | { kind: "bone"; id: BoneId }
  | { kind: "joy"; id: BoneId; sx: number; sy: number; angle: number; swing: number; twist: number }
  | { kind: "pelvis"; sx: number; sy: number; angle: number; swing: number; twist: number }
  | { kind: "move"; sx: number; sy: number; ox: number; oy: number; oz: number }
  | {
      kind: "rotate"; target: Target; lx: number; ly: number; lt: number; vYaw: number; vPitch: number;
      rawYaw: number; committed: boolean; fx?: boolean;
    }
  | { kind: "pan"; sx: number; sy: number; ox: number; oy: number }
  | { kind: "frame"; sx: number; sy: number; t0: { x: number; y: number; z: number }; px: number; py: number }
  | { kind: "hbone"; id: HandBoneId }
  | { kind: "cbone"; id: string }
  | { kind: "cjoy"; id: string; sx: number; sy: number; h0: number; v0: number }
  | { kind: "hjoy"; sx: number; sy: number; angle: number; swing: number; twist: number };

/** Qué se gira: la cámara (toda la escena) o el personaje (su orientación en el mundo). */
type Target = "camera" | "pose";

const allBodies = () =>
  Object.fromEntries(PRESETS.map((p) => [p.id, defaultBody(p.id)])) as Record<PresetId, BodySettings>;

export default function Editor({ username }: { username: string }) {
  const [resolution, setResolution] = useState(64);
  const [style, setStyle] = useState<StyleId>("sombreado");
  const [paletteId, setPaletteId] = useState(PALETTES[0].id);
  // Shader de pixel art y sombra en el suelo.
  const [shader, setShader] = useState<Shader>(() => shaderPreset("basico"));
  const [groundShadow, setGroundShadow] = useState(false);
  /** Cambia un ajuste del shader (deja de ser un estilo predefinido). */
  const tweakShader = (patch: Partial<Shader>) => { setShader((sh) => ({ ...sh, ...patch, id: "personalizado" })); setStyle("sombreado"); };
  const [preset, setPreset] = useState<PresetId>("hombre");
  const [bodies, setBodies] = useState(allBodies);
  const body = bodies[preset];
  const [pose, setPose] = useState<Pose>(() => defaultPose("hombre", defaultBody("hombre"), 64));
  const [selected, setSelected] = useState<BoneId | null>(null);
  // Física (tela, líquido, llama…) mientras se mueve o gira el modelo; al soltar se queda congelada.
  const [physOnMove, setPhysOnMove] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showJoints, setShowJoints] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [ik, setIk] = useState(true);
  const [camera, setCamera] = useState<Camera>(defaultCamera);
  const [light, setLight] = useState<Vec3>(DEFAULT_LIGHT); // en el mundo
  const [materials, setMaterials] = useState(defaultMaterials);
  const [emission, setEmission] = useState(defaultEmission);
  const [outfit, setOutfitRaw] = useState<Outfit>(emptyOutfit);
  // Forma de cada tela fijada con la física (coordenadas locales del personaje).
  const [cloth, setCloth] = useState<Partial<Record<ItemId, Float32Array>>>({});
  // Postura con la que se guardó la tela: mientras no cambie, la tela se dibuja exactamente como quedó.
  const [clothPose, setClothPose] = useState<Pose | undefined>(undefined);
  const [physics, setPhysics] = useState(false); // simulación de la tela en marcha
  const setOutfit = (o: Outfit) => {
    // Al ponerle un instrumento, adopta directamente su pose de tocar (la batería, sentado en el taburete…).
    const inst = equippedInstrument(o);
    if (kind === "humano" && inst && !outfit.items.includes(inst)) {
      const play = POSE_PRESETS.find((p) => p.for?.includes(inst));
      if (play) setTimeout(() => applyPosePreset(play.id), 0);
    }
    setOutfitRaw(o);
    setCloth((c) => Object.fromEntries(Object.entries(c).filter(([k]) => o.items.includes(k as ItemId))));
  };
  const [view, setView] = useState<View>({ zoom: 8, panX: 0, panY: 0 });
  const [exportScale, setExportScale] = useState(1);
  const [exportTrim, setExportTrim] = useState(false);
  const [past, setPast] = useState<Snap[]>([]);
  const [future, setFuture] = useState<Snap[]>([]);

  // ---------- Modelo: humano, mano u objeto ----------
  const [kind, setKind] = useState<Kind>("humano");
  const [handPose, setHandPose] = useState<HandPose>(defaultHandPose);
  const [handSettings, setHandSettings] = useState<HandSettings>(defaultHandSettings);
  const [handSel, setHandSel] = useState<HandBoneId | null>(null);
  // Criaturas: cada una guarda su pose, tamaño y colores.
  const [creatureId, setCreatureId] = useState<CreatureId>("perro");
  const [creaturePoses, setCreaturePoses] = useState<Record<string, CreaturePose>>({});
  const [creatureSettings, setCreatureSettings] = useState<Record<string, CreatureSettings>>({});
  const [creatureSel, setCreatureSel] = useState<string | null>(null);
  const cdef = CREATURE_BY_ID[creatureId];
  const cpose = creaturePoses[creatureId] ?? restCreaturePose(cdef);
  const cset = creatureSettings[creatureId] ?? defaultCreatureSettings(creatureId);
  const setCPose = (p: CreaturePose) => setCreaturePoses((all) => ({ ...all, [creatureId]: p }));
  const updateCSet = (patch: Partial<CreatureSettings>) => setCreatureSettings((all) => ({ ...all, [creatureId]: { ...(all[creatureId] ?? defaultCreatureSettings(creatureId)), ...patch } }));
  const [propId, setPropId] = useState<PropId>("pocion");
  const [propSettings, setPropSettings] = useState<Record<PropId, PropSettings>>(
    () => Object.fromEntries(PROPS.map((p) => [p.id, defaultPropSettings(p.id)])) as Record<PropId, PropSettings>,
  );
  const propSet = propSettings[propId];
  // Animación de los efectos (llama, rayo, burbuja): se simula con el botón derecho y se queda en el último fotograma.
  const [propAnim, setPropAnim] = useState<PropAnim>(restAnim);
  const animated = ANIMATED.includes(propId);
  // Líquido derramado: gotas que caen y charcos en el suelo (en el mundo).
  const [spill, setSpill] = useState<Spill>(emptySpill);
  const updateProp = (patch: Partial<PropSettings>) => setPropSettings((all) => ({ ...all, [propId]: { ...all[propId], ...patch } }));
  // Colocación (posición y orientación) que tenía cada tipo de modelo, para recuperarla al volver a él.
  const placements = useRef<Partial<Record<Kind, Pose>>>({});
  const subject = useMemo<Subject>(() => (
    kind === "mano" ? { kind: "mano", hand: handPose, settings: handSettings }
      : kind === "criatura" ? { kind: "criatura", id: creatureId, pose: cpose, settings: cset }
      : kind === "objeto" ? { kind: "objeto", id: propId, settings: propSet, anim: animated ? propAnim : undefined, spill }
        : { kind: "humano" }
  ), [kind, handPose, handSettings, propId, propSet, animated, propAnim, spill, creatureId, cpose, cset]);

  const palette = PALETTES.find((p) => p.id === paletteId)!;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spriteRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const animRef = useRef<number | null>(null);
  const spaceRef = useRef(false);
  const [dragging, setDragging] = useState<Drag["kind"] | null>(null);
  const [showHelp, setShowHelp] = useState(true);
  const sizeRef = useRef({ w: 0, h: 0 });
  const [size, setSize] = useState({ w: 0, h: 0 });

  // ---------- Render del sprite ----------
  const renderOpts = useMemo(
    () => ({ resolution, preset, body, pose, style, palette, light, materials, camera, outfit, cloth, clothLive: physics, clothPose, emission, subject, shader, groundShadow }),
    [resolution, preset, body, pose, style, palette, light, materials, camera, outfit, cloth, physics, clothPose, emission, subject, shader, groundShadow],
  );
  // La hoja ocupa todo el lienzo: se renderiza la zona visible (no solo el marco de exportación).
  const sprite = useMemo(() => {
    if (typeof window === "undefined" || !size.w) return null;
    const { zoom, panX, panY } = view;
    return renderSprite(renderOpts, {
      x0: Math.floor(-panX / zoom) - 1, y0: Math.floor(-panY / zoom) - 1,
      x1: Math.ceil((size.w - panX) / zoom) + 1, y1: Math.ceil((size.h - panY) / zoom) + 1,
    });
  }, [renderOpts, view, size]);
  const skeleton = useMemo(() => solve(pose, preset, body, resolution, camera), [pose, preset, body, resolution, camera]);
  const handSk = useMemo(() => solveHand(pose, handPose, handSettings, resolution, camera), [pose, handPose, handSettings, resolution, camera]);
  const creatureSk = useMemo(() => solveCreature(cdef, pose, cpose, cset, resolution, camera), [cdef, pose, cpose, cset, resolution, camera]);
  const solveCreatureWith = (cp: CreaturePose) => solveCreature(cdef, pose, cp, cset, resolution, camera);
  const cHandles = useMemo(() => creatureHandles(cdef), [cdef]);
  /** Resuelve la mano con otra pose de dedos (para la hitbox y el IK). */
  const solveHandWith = (hp: HandPose) => solveHand(pose, hp, handSettings, resolution, camera);

  const fitView = useCallback((res: number) => {
    const { w, h } = sizeRef.current;
    if (!w || !h) return;
    const zoom = Math.max(1, Math.floor((Math.min(w, h) * 0.88) / res));
    setView({ zoom, panX: Math.round((w - res * zoom) / 2), panY: Math.round((h - res * zoom) / 2) });
  }, []);

  // Tamaño del lienzo
  useEffect(() => {
    const el = wrapRef.current!;
    let first = true;
    const ro = new ResizeObserver(() => {
      sizeRef.current = { w: el.clientWidth, h: el.clientHeight };
      setSize(sizeRef.current);
      if (first) { first = false; fitView(resolution); }
    });
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toScreen = useCallback((x: number, y: number) => ({ x: view.panX + x * view.zoom, y: view.panY + y * view.zoom }), [view]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { w, h } = size;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);

    const { zoom, panX, panY } = view;
    const ext = resolution * zoom;

    // Hoja a cuadros (transparencia) en todo el lienzo, alineada con los píxeles del sprite.
    const cell = zoom >= 8 ? zoom : zoom * Math.ceil(8 / zoom);
    const pc = document.createElement("canvas");
    pc.width = cell * 2; pc.height = cell * 2;
    const pctx = pc.getContext("2d")!;
    pctx.fillStyle = "#2a2a36"; pctx.fillRect(0, 0, cell * 2, cell * 2);
    pctx.fillStyle = "#32323f"; pctx.fillRect(cell, 0, cell, cell); pctx.fillRect(0, cell, cell, cell);
    const pattern = ctx.createPattern(pc, "repeat")!;
    pattern.setTransform(new DOMMatrix().translate(panX, panY));
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, w, h);

    // Maniquí (también fuera del marco, para no perderlo al moverlo).
    if (sprite) {
      if (!spriteRef.current) spriteRef.current = document.createElement("canvas");
      const sc = spriteRef.current;
      sc.width = sprite.img.width; sc.height = sprite.img.height;
      sc.getContext("2d")!.putImageData(sprite.img, 0, 0);
      ctx.drawImage(sc, panX + sprite.x * zoom, panY + sprite.y * zoom, sprite.img.width * zoom, sprite.img.height * zoom);
    }

    if (showGrid && zoom >= 6) {
      ctx.strokeStyle = "rgba(255,255,255,0.05)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      const ox = ((panX % zoom) + zoom) % zoom, oy = ((panY % zoom) + zoom) % zoom;
      for (let x = ox; x < w; x += zoom) { ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, h); }
      for (let y = oy; y < h; y += zoom) { ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5); }
      ctx.stroke();
    }

    // Fuera del marco de exportación: oscurecido.
    ctx.fillStyle = "rgba(6,6,10,0.3)";
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.rect(panX, panY, ext, ext);
    ctx.fill("evenodd");
    // Marco de exportación (su borde se arrastra para encuadrar)
    ctx.strokeStyle = "rgba(255,204,0,0.8)";
    ctx.lineWidth = 2;
    ctx.strokeRect(panX - 1, panY - 1, ext + 2, ext + 2);
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,204,0,0.9)";
    ctx.textBaseline = "bottom";
    ctx.fillText(`${resolution} × ${resolution} · arrastra el borde para encuadrar`, panX, panY - 5);

    const square = (x: number, y: number) => {
      const r = toScreen(x, y);
      ctx.fillStyle = "#4fd1ff";
      ctx.fillRect(r.x - 5, r.y - 5, 10, 10);
      ctx.strokeStyle = "#0b0b10";
      ctx.lineWidth = 1;
      ctx.strokeRect(r.x - 5.5, r.y - 5.5, 11, 11);
    };
    const handle = (x: number, y: number, joy: boolean, sel: boolean) => {
      const p = toScreen(x, y);
      ctx.beginPath();
      if (joy) {
        const r = sel ? 7 : 5.5;
        ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x + r, p.y); ctx.lineTo(p.x, p.y + r); ctx.lineTo(p.x - r, p.y); ctx.closePath();
      } else ctx.arc(p.x, p.y, sel ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = sel ? "#ffcc00" : "rgba(20,20,28,0.85)";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#ffcc00";
      ctx.stroke();
    };
    if (showJoints && kind === "mano") {
      // Mano: huesos, articulaciones de los dedos (círculos), muñeca (rombo) y cuadrado para moverla.
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "rgba(255,196,0,0.5)";
      ctx.beginPath();
      for (const b of Object.values(handSk.bones)) {
        const a = toScreen(b.start.x, b.start.y), e = toScreen(b.end.x, b.end.y);
        ctx.moveTo(a.x, a.y); ctx.lineTo(e.x, e.y);
      }
      ctx.stroke();
      const backZ = handSk.bones.palm.start.z + handSk.scale * 0.05;
      for (const h of HAND_HANDLES) {
        const b = handSk.bones[h.id];
        ctx.globalAlpha = b.end.z > backZ ? 0.45 : 1;
        handle(b.end.x, b.end.y, !!h.joy, handSel === h.id);
      }
      ctx.globalAlpha = 1;
      square(handSk.root.x, handSk.root.y);
    } else if (showJoints && kind === "criatura") {
      // Criatura: huesos, articulaciones (rombos: giro con joystick) y cuadrado para moverla.
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "rgba(255,196,0,0.5)";
      ctx.beginPath();
      for (const b of cdef.bones) {
        if (b.hidden) continue;
        const q = creatureSk.bones[b.id], a = toScreen(q.start.x, q.start.y), e = toScreen(q.end.x, q.end.y);
        ctx.moveTo(a.x, a.y); ctx.lineTo(e.x, e.y);
      }
      ctx.stroke();
      const backZ = creatureSk.root.z + creatureSk.scale * 0.04;
      for (const h of cHandles) {
        const q = creatureSk.bones[h.id];
        ctx.globalAlpha = q.end.z > backZ ? 0.45 : 1;
        handle(q.end.x, q.end.y, !!h.joy, creatureSel === h.id);
      }
      ctx.globalAlpha = 1;
      square(creatureSk.root.x, creatureSk.root.y);
    } else if (showJoints && kind === "objeto") {
      const r = projectPoint(camera, { x: pose.x, y: pose.y, z: pose.z ?? 0 }, resolution);
      square(r.x, r.y);
    } else if (showJoints) {
      // Huesos
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(255,196,0,0.55)";
      ctx.beginPath();
      for (const b of BONES) {
        const s = skeleton.bones[b.id];
        const a = toScreen(s.start.x, s.start.y), e = toScreen(s.end.x, s.end.y);
        ctx.moveTo(a.x, a.y); ctx.lineTo(e.x, e.y);
      }
      ctx.stroke();
      // Articulaciones
      for (const b of BONES) {
        if (!b.draggable) continue;
        const s = skeleton.bones[b.id];
        const p = toScreen(s.end.x, s.end.y);
        const isSel = selected === b.id;
        ctx.globalAlpha = s.end.z > skeleton.root.z + skeleton.scale * 0.03 ? 0.45 : 1;
        ctx.beginPath();
        if (b.joystick) {
          const r = isSel ? 7 : 5.5;
          ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x + r, p.y); ctx.lineTo(p.x, p.y + r); ctx.lineTo(p.x - r, p.y); ctx.closePath();
        } else {
          ctx.arc(p.x, p.y, isSel ? 6 : 4.5, 0, Math.PI * 2);
        }
        ctx.fillStyle = isSel ? "#ffcc00" : "rgba(20,20,28,0.85)";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#ffcc00";
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // Raíz: anillo = rotar la pelvis; cuadrado = mover el maniquí.
      const r = toScreen(skeleton.root.x, skeleton.root.y);
      const pelSel = selected === "pelvis";
      ctx.beginPath();
      ctx.arc(r.x, r.y, PELVIS_RING, 0, Math.PI * 2);
      ctx.lineWidth = pelSel ? 3 : 2;
      ctx.strokeStyle = pelSel ? "#4fd1ff" : "rgba(79,209,255,0.6)";
      ctx.stroke();
      ctx.fillStyle = "#4fd1ff";
      ctx.fillRect(r.x - 5, r.y - 5, 10, 10);
      ctx.strokeStyle = "#0b0b10";
      ctx.lineWidth = 1;
      ctx.strokeRect(r.x - 5.5, r.y - 5.5, 11, 11);
    }
  }, [sprite, size, view, resolution, showGrid, showJoints, skeleton, selected, toScreen, kind, handSk, handSel, camera, pose, cdef, creatureSk, cHandles, creatureSel]);

  useEffect(() => { draw(); }, [draw]);

  // ---------- Historial ----------
  const commit = useCallback(() => {
    setPast((p) => [...p.slice(-99), { pose, hand: handPose, creature: { id: creatureId, pose: cpose } }]);
    setFuture([]);
  }, [pose, handPose, creatureId, cpose]);
  const restore = (s: Snap) => {
    setPose(s.pose); setHandPose(s.hand);
    if (s.creature) { const c = s.creature; setCreaturePoses((all) => ({ ...all, [c.id]: c.pose })); }
  };
  const undo = useCallback(() => {
    if (!past.length) return;
    if (animRef.current !== null) { cancelAnimationFrame(animRef.current); animRef.current = null; }
    setFuture((f) => [{ pose, hand: handPose, creature: { id: creatureId, pose: cpose } }, ...f]);
    restore(past[past.length - 1]);
    setPast(past.slice(0, -1));
  }, [past, pose, handPose, creatureId, cpose]);
  const redo = useCallback(() => {
    if (!future.length) return;
    if (animRef.current !== null) { cancelAnimationFrame(animRef.current); animRef.current = null; }
    setPast((p) => [...p, { pose, hand: handPose, creature: { id: creatureId, pose: cpose } }]);
    restore(future[0]);
    setFuture(future.slice(1));
  }, [future, pose, handPose, creatureId, cpose]);
  const updatePose = (fn: (p: Pose) => Pose) => { commit(); setPose(fn); };
  /** Límites articulares + hitbox: la nueva pose no puede hacer que una parte atraviese a otra. */
  const constrain = (prev: Pose, next: Pose) => constrainStep(prev, clampPose(next), { preset, body, resolution, outfit });
  const setPoseChecked = (next: Pose) => setPose(constrain(pose, next));
  /** Igual para la mano: límites de cada falange y hitbox entre dedos. */
  const setHandChecked = (next: HandPose) => setHandPose(constrainHandStep(handPose, clampHand(next), solveHandWith));

  /** Cambia el tipo de modelo, guardando la colocación del anterior. */
  const changeKind = (k: Kind) => {
    if (k === kind) return;
    stopAnim();
    killFx();
    placements.current[kind] = pose;
    const saved = placements.current[k];
    const base = k === "humano" ? defaultPose(preset, body, resolution)
      : { ...pose, ...(k === "mano" ? defaultHandPlacement(resolution) : k === "criatura" ? defaultCreaturePlacement(cdef, resolution, cset) : defaultPropPlacement(resolution)) };
    setPose(saved ?? base);
    setPast([]); setFuture([]);
    setSelected(null); setHandSel(null); setCreatureSel(null);
    setKind(k);
  };

  // ---------- Interacción ----------
  const local = (e: React.PointerEvent | React.WheelEvent | React.MouseEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toSprite = (sx: number, sy: number) => ({ x: (sx - view.panX) / view.zoom, y: (sy - view.panY) / view.zoom });

  /** Articulación de la mano bajo el cursor (o "root": el cuadrado para moverla). */
  const hitHand = (sx: number, sy: number): HandBoneId | "root" | null => {
    if (!showJoints) return null;
    const r = toScreen(handSk.root.x, handSk.root.y);
    if (Math.abs(sx - r.x) <= 6 && Math.abs(sy - r.y) <= 6) return "root";
    let best: HandBoneId | null = null, bestD = 7 * 7;
    for (const h of HAND_HANDLES) {
      const p = toScreen(handSk.bones[h.id].end.x, handSk.bones[h.id].end.y);
      const d = (p.x - sx) ** 2 + (p.y - sy) ** 2;
      if (d < bestD) { bestD = d; best = h.id; }
    }
    return best;
  };
  /** Articulación de la criatura bajo el cursor (o "root": el cuadrado para moverla). */
  const hitCreature = (sx: number, sy: number): string | null => {
    if (!showJoints) return null;
    const r = toScreen(creatureSk.root.x, creatureSk.root.y);
    if (Math.abs(sx - r.x) <= 6 && Math.abs(sy - r.y) <= 6) return "root";
    let best: string | null = null, bestD = 8 * 8;
    for (const h of cHandles) {
      const q = creatureSk.bones[h.id], p = toScreen(q.end.x, q.end.y);
      const d = (p.x - sx) ** 2 + (p.y - sy) ** 2;
      if (d < bestD) { bestD = d; best = h.id; }
    }
    return best;
  };
  const hitPropRoot = (sx: number, sy: number) => {
    if (!showJoints) return false;
    const o = projectPoint(camera, { x: pose.x, y: pose.y, z: pose.z ?? 0 }, resolution);
    const r = toScreen(o.x, o.y);
    return Math.abs(sx - r.x) <= 6 && Math.abs(sy - r.y) <= 6;
  };

  const hitJoint = (sx: number, sy: number): BoneId | "root" | null => {
    if (!showJoints || kind !== "humano") return null;
    const r = toScreen(skeleton.root.x, skeleton.root.y);
    if (Math.abs(sx - r.x) <= 6 && Math.abs(sy - r.y) <= 6) return "root";
    let best: BoneId | null = null, bestD = 9 * 9;
    for (const b of BONES) {
      if (!b.draggable) continue;
      const p = toScreen(skeleton.bones[b.id].end.x, skeleton.bones[b.id].end.y);
      const d = (p.x - sx) ** 2 + (p.y - sy) ** 2;
      if (d < bestD) { bestD = d; best = b.id; }
    }
    if (best) return best;
    // Anillo de la pelvis
    const dr = Math.hypot(sx - r.x, sy - r.y);
    if (dr >= PELVIS_RING - 5 && dr <= PELVIS_RING + 5) return "pelvis";
    return null;
  };

  // ---------- Física de la tela (solo mientras se mantiene el botón derecho; al soltar se congela) ----------
  const simInputs = useRef({ pose, preset, body, resolution, outfit, cloth, clothPose, propSet, propId });
  simInputs.current = { pose, preset, body, resolution, outfit, cloth, clothPose, propSet, propId };
  type PhysState = { raf: number; last: number; sim: Partial<Record<ItemId, { P: Float64Array; prev: Float64Array }>> };
  const physRef = useRef<PhysState | null>(null);

  const startPhysics = () => {
    if (physRef.current) return;
    if (kind !== "humano") return; // la ropa (y su tela) solo la lleva el humanoide
    const items = simInputs.current.outfit.items.filter(isCloth);
    if (!items.length) return;
    const st: PhysState = { raf: 0, last: performance.now(), sim: {} };
    physRef.current = st;
    setPhysics(true);
    const frame = (t: number) => {
      const { pose: p, preset: pr, body: b, resolution: res, outfit: o, cloth: saved, clothPose: savedPose } = simInputs.current;
      const sk = solve(p, pr, b, res);
      const next: Partial<Record<ItemId, Float32Array>> = {};
      const dt = Math.min(1 / 30, Math.max(1 / 240, (t - st.last) / 1000));
      st.last = t;
      for (const item of o.items.filter(isCloth)) {
        const rig = rigFor(item, sk);
        if (!rig) continue;
        let s = st.sim[item];
        if (!s || s.P.length !== rig.rest.length) {
          // Se parte de lo que se ve ahora mismo (misma regla que al dibujar), para que no haya saltos.
          const P = clothPositions(rig, p, saved[item], false, savedPose);
          s = st.sim[item] = { P, prev: Float64Array.from(P) };
        }
        // Varios subpasos por fotograma para que la tela sea estable.
        for (let k = 0; k < 4; k++) simStep(rig, s.P, s.prev, dt / 4);
        next[item] = toLocal(p, rig.U, s.P);
      }
      setCloth((c) => ({ ...c, ...next }));
      setClothPose(p);
      st.raf = requestAnimationFrame(frame);
    };
    st.raf = requestAnimationFrame(frame);
  };
  // ---------- Animación de efectos (mientras se mantiene el botón derecho) ----------
  // La velocidad y la aceleración del objeto (al arrastrarlo) alimentan muelles: la llama se inclina y se estira,
  // la pompa se deforma, el líquido hace olas. Al soltar, todo se congela en el fotograma actual, como la tela.
  type FxState = {
    raf: number; last: number; pos: { x: number; y: number; z: number } | null; vel: { x: number; y: number; z: number };
  };
  const fxRef = useRef<FxState | null>(null);
  const startFx = () => {
    if (fxRef.current) return;
    if (kind !== "objeto" || !animated) return;
    const st: FxState = { raf: 0, last: performance.now(), pos: null, vel: { x: 0, y: 0, z: 0 } };
    fxRef.current = st;
    const frame = (t: number) => {
      const dt = Math.min(1 / 30, Math.max(1 / 240, (t - st.last) / 1000));
      st.last = t;
      const { pose: p, resolution: res, propSet: ps, propId: pid } = simInputs.current;
      const S = propScale(res, ps);
      const liquid = !!PROP_BY_ID[pid].liquid;
      // Recipientes: cuenta el movimiento del centro del líquido, así que girarlo o inclinarlo también lo agita.
      const c = liquid ? applyM(orientMatrix(p), { x: 0, y: -0.3, z: 0 }) : { x: 0, y: 0, z: 0 };
      const cur = { x: p.x + c.x * S, y: p.y + c.y * S, z: (p.z ?? 0) + c.z * S };
      const raw = st.pos ? { x: (cur.x - st.pos.x) / dt / S, y: (cur.y - st.pos.y) / dt / S, z: (cur.z - st.pos.z) / dt / S } : { x: 0, y: 0, z: 0 };
      const vel = { x: st.vel.x * 0.6 + raw.x * 0.4, y: st.vel.y * 0.6 + raw.y * 0.4, z: st.vel.z * 0.6 + raw.z * 0.4 };
      const accel = { x: (vel.x - st.vel.x) / dt, y: (vel.y - st.vel.y) / dt, z: (vel.z - st.vel.z) / dt };
      st.pos = cur;
      st.vel = vel;
      setPropAnim((a) => stepAnim(a, dt, vel, accel));
      // Gotas: caen con gravedad; al llegar al suelo salpican un poco y se suman a un charco, que se va extendiendo.
      // Gravedad algo más suave que la real (49 alturas de objeto/s²) para que el chorro se llegue a ver.
      const fy = floorY(p, res), g = DROP_G * S;
      setSpill((sp) => {
        if (!sp.drops.length && !sp.puddles.some((pd) => (pd.age ?? 10) < 3)) return sp;
        let next: Spill = { drops: [], puddles: sp.puddles.map((pd) => ((pd.age ?? 10) < 3 ? { ...pd, age: (pd.age ?? 0) + dt } : pd)) };
        for (const d of sp.drops) {
          const v = { x: d.v.x * 0.995, y: d.v.y + g * dt, z: d.v.z * 0.995 };
          const q = { x: d.p.x + v.x * dt, y: d.p.y + v.y * dt, z: d.p.z + v.z * dt };
          if (q.y < fy) { next.drops.push({ p: q, v, vol: d.vol }); continue; }
          // Salpicadura: si cae con fuerza, un par de gotitas rebotan hacia arriba y hacia fuera.
          let vol = d.vol;
          if (v.y > 3 * S && d.vol > 0.05 && next.drops.length < 300) {
            for (let k = 0; k < 2; k++) {
              const a = Math.random() * Math.PI * 2, sp2 = (0.3 + Math.random() * 0.4) * S;
              next.drops.push({ p: { x: q.x, y: fy - 0.5, z: q.z }, v: { x: Math.cos(a) * sp2 + v.x * 0.3, y: -v.y * (0.3 + Math.random() * 0.15), z: Math.sin(a) * sp2 + v.z * 0.3 }, vol: d.vol * 0.12 });
              vol -= d.vol * 0.12;
            }
          }
          next = addPuddle(next, q.x, fy, q.z, vol, S, true);
        }
        return next;
      });
      st.raf = requestAnimationFrame(frame);
    };
    st.raf = requestAnimationFrame(frame);
  };
  /** Al soltar, todo se congela en el fotograma actual: la llama, el oleaje y las gotas que estén en el aire. */
  const stopFx = () => killFx();
  const killFx = () => {
    if (!fxRef.current) return;
    cancelAnimationFrame(fxRef.current.raf);
    fxRef.current = null;
  };
  useEffect(() => () => { if (fxRef.current) cancelAnimationFrame(fxRef.current.raf); }, []);

  // ---------- Derrame del líquido ----------
  /** Suelo donde caen las gotas: la altura de apoyo de los objetos (o la base del recipiente, si está más abajo). */
  const floorY = (p: Pose, res: number) => Math.max(res * 0.9, p.y);
  /** Gravedad de las gotas, en alturas de objeto por segundo². */
  const DROP_G = 22;
  /** Suma volumen a un charco: se une al más cercano si se toca con él; si no, crea otro. */
  const addPuddle = (sp: Spill, x: number, y: number, z: number, vol: number, S: number, fresh = false): Spill => {
    const R = (v: number) => Math.sqrt(v / (Math.PI * PUDDLE_THICK * S));
    const near = sp.puddles.findIndex((pd) => Math.hypot(pd.x - x, pd.z - z) < R(pd.vol) + R(vol) * 0.6);
    // Un charco nuevo de gotas empieza recogido y se extiende; el que se forma de golpe ya está extendido.
    if (near < 0) return { ...sp, puddles: [...sp.puddles, { x, y, z, vol, seed: Math.random() * 6.28, age: fresh ? 0 : 10 }].slice(-12) };
    const pd = sp.puddles[near], tot = pd.vol + vol;
    // Lo que se añade todavía tiene que extenderse: el charco "rejuvenece" en proporción.
    const age = fresh ? Math.min(pd.age ?? 10, 3) * (pd.vol / tot) : pd.age;
    const merged = { ...pd, x: (pd.x * pd.vol + x * vol) / tot, z: (pd.z * pd.vol + z * vol) / tot, vol: tot, age };
    return { ...sp, puddles: sp.puddles.map((q, i) => (i === near ? merged : q)) };
  };
  // Si el recipiente está abierto y su inclinación (o el oleaje) deja el líquido por encima del borde más bajo,
  // el exceso se derrama por ese punto: con la animación en marcha salen gotas; si no, va directo al charco.
  useEffect(() => {
    if (kind !== "objeto" || !PROP_BY_ID[propId].liquid) return;
    if (PROP_BY_ID[propId].corked && propSet.cork) return;
    const prof = vesselProfile(propId);
    const U = liquidUp(pose, propAnim);
    const full = fullVolume(prof);
    const capFrac = capacity(prof, U, true) / full;
    // Además del nivel medio, las crestas de las olas que pasan por encima del borde rebosan.
    let lost = Math.max(0, propSet.fill - capFrac);
    if (fxRef.current && lost < 0.003) {
      const cr = rimCrest(prof, U, propSet.fill, liquidWaves(pose, propAnim));
      if (cr.excess > 0) lost = Math.min(propSet.fill, (cr.excess * cr.R * cr.R * 1.2) / full);
    }
    if (lost < 0.003) return;
    updateProp({ fill: Math.max(0, propSet.fill - lost) });
    const S = propScale(resolution, propSet);
    const rim = applyM(orientMatrix(pose), lowestRim(prof, U).point);
    const at = { x: pose.x + rim.x * S, y: pose.y + rim.y * S, z: (pose.z ?? 0) + rim.z * S };
    const volPx = lost * full * S * S * S;
    if (fxRef.current) {
      const n = Math.max(1, Math.min(30, Math.round(lost / 0.012)));
      const h = Math.hypot(rim.x, rim.z) || 1;
      const out = { x: rim.x / h, z: rim.z / h };
      const vel0 = fxRef.current.vel;
      // Repartidas a lo largo del borde (no todas del mismo punto) y algo escalonadas, para que formen una lámina
      // o un chorro en lugar de un grumo.
      const drops = Array.from({ length: n }, () => ({
        p: {
          x: at.x + (Math.random() - 0.5) * 0.14 * S * -out.z + (Math.random() - 0.5) * 0.03 * S, y: at.y + Math.random() * 0.03 * S,
          z: at.z + (Math.random() - 0.5) * 0.14 * S * out.x,
        },
        // Salen hacia fuera del borde y con la velocidad que llevaba el recipiente (si se lanza, el líquido vuela).
        v: {
          x: out.x * S * (0.25 + Math.random() * 0.35) + vel0.x * S, y: -S * Math.random() * 0.15 + vel0.y * S,
          z: out.z * S * (0.25 + Math.random() * 0.35) + vel0.z * S,
        },
        vol: volPx / n,
      }));
      setSpill((sp) => ({ ...sp, drops: [...sp.drops, ...drops].slice(-240) }));
    } else {
      setSpill((sp) => addPuddle(sp, at.x, floorY(pose, resolution), at.z, volPx, S));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, propId, pose.yaw, pose.pitch, pose.rotation, propAnim, propSet.fill, propSet.cork]);

  /** Deja de simular la tela: se queda congelada tal como estaba.  */
  const stopPhysics = () => {
    // Al soltar, la tela se queda exactamente como estaba en ese instante (aunque esté en el aire).
    if (!physRef.current) return;
    cancelAnimationFrame(physRef.current.raf);
    physRef.current = null;
    setPhysics(false);
  };
  useEffect(() => () => { if (physRef.current) cancelAnimationFrame(physRef.current.raf); }, []);

  // ---------- Animaciones (inercia y transiciones suaves) ----------
  const stopAnim = () => {
    if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    animRef.current = null;
  };
  // La inclinación no tiene tope: se puede dar la vuelta completa al maniquí.
  const clampPitch = (p: number) => normAngle(p);

  /** Cambia la orientación de la cámara o del personaje. */
  /** Punto del mundo en el centro del marco. */
  const frameTarget = () => camera.target ?? { x: resolution / 2, y: resolution / 2, z: 0 };
  const setOrient = (target: Target, fn: (o: Orientation) => Partial<Orientation>) => {
    if (target === "camera") setCamera((c) => ({ ...c, ...fn(c) }));
    else setPose((p) => ({ ...p, ...fn(p) }));
  };
  const orientOf = (target: Target): Orientation => (target === "camera" ? camera : pose);

  const startInertia = (target: Target, vYaw: number, vPitch: number) => {
    stopAnim();
    let last = performance.now();
    const step = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      const decay = Math.exp(-dt * 6);
      vYaw *= decay; vPitch *= decay;
      if (Math.abs(vYaw) < 0.03 && Math.abs(vPitch) < 0.03) { animRef.current = null; return; }
      if (target === "pose" && kind === "objeto") setPose((p) => ({ ...p, ...tumble(p, camera, vYaw * dt, vPitch * dt) }));
      else setOrient(target, (o) => ({ yaw: normAngle(o.yaw + vYaw * dt), pitch: clampPitch(o.pitch + vPitch * dt) }));
      animRef.current = requestAnimationFrame(step);
    };
    animRef.current = requestAnimationFrame(step);
  };

  /** Transición suave hasta una orientación (por el camino más corto). */
  const animateTo = (target: Target, yaw: number, pitch: number, rotation?: number) => {
    stopAnim();
    if (target === "pose") commit();
    const cur = orientOf(target);
    const from = { yaw: cur.yaw, pitch: cur.pitch, rotation: cur.rotation };
    const dYaw = normAngle(yaw - from.yaw);
    const dPitch = normAngle(pitch - from.pitch);
    const dRot = rotation === undefined ? 0 : normAngle(rotation - from.rotation);
    const t0 = performance.now(), dur = 260;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3); // ease-out
      setOrient(target, () => ({
        yaw: normAngle(from.yaw + dYaw * e),
        pitch: normAngle(from.pitch + dPitch * e),
        rotation: normAngle(from.rotation + dRot * e),
      }));
      animRef.current = k < 1 ? requestAnimationFrame(step) : null;
    };
    animRef.current = requestAnimationFrame(step);
  };

  /** Endereza la cámara a la dirección de 45° más cercana. */
  const snapCamera = () => {
    const step = Math.PI / 4;
    animateTo("camera", Math.round(camera.yaw / step) * step, 0, 0);
  };

  /** Aplica una pose predefinida con transición suave, manteniendo los pies en el suelo. */
  const applyPosePreset = (id: PosePresetId) => {
    stopAnim();
    commit();
    const target = presetAngles(id);
    const from = pose;
    // Mantener el suelo: compara el punto más bajo de los pies antes y después.
    const ground = feetBottom(from, preset, body, resolution);
    const dy = ground - feetBottom({ ...from, ...target }, preset, body, resolution);
    const t0 = performance.now(), dur = 320;
    const lerpRec = (a: Record<BoneId, number>, b: Record<BoneId, number>, e: number) => {
      const out = {} as Record<BoneId, number>;
      for (const k of Object.keys(b) as BoneId[]) out[k] = normAngle(a[k] + normAngle(b[k] - a[k]) * e);
      return out;
    };
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; // ease-in-out
      setPose((ps) => ({
        ...ps,
        y: from.y + dy * e,
        angles: lerpRec(from.angles, target.angles, e),
        swing: lerpRec(from.swing, target.swing, e),
        twist: lerpRec(from.twist, target.twist, e),
      }));
      animRef.current = k < 1 ? requestAnimationFrame(step) : null;
    };
    animRef.current = requestAnimationFrame(step);
  };

  /** Pose predefinida de la mano, con la misma transición suave. */
  const applyHandPose = (id: HandPoseId) => {
    stopAnim();
    commit();
    const target = handPreset(id), from = handPose;
    const t0 = performance.now(), dur = 280;
    const lerp = (a: Record<HandBoneId, number>, b: Record<HandBoneId, number>, e: number) =>
      Object.fromEntries((Object.keys(b) as HandBoneId[]).map((k) => [k, normAngle(a[k] + normAngle(b[k] - a[k]) * e)])) as Record<HandBoneId, number>;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      setHandPose({ angles: lerp(from.angles, target.angles, e), swing: lerp(from.swing, target.swing, e), twist: lerp(from.twist, target.twist, e) });
      animRef.current = k < 1 ? requestAnimationFrame(step) : null;
    };
    animRef.current = requestAnimationFrame(step);
  };

  /** Pose predefinida de la criatura, con transición suave y apoyada en el suelo (salvo los peces). */
  const applyCreaturePose = (id: string) => {
    stopAnim();
    commit();
    const target = creaturePreset(cdef, id), from = cpose;
    const dy = cdef.floats ? 0 : creatureBottom(cdef, solveCreatureWith(from)) - creatureBottom(cdef, solveCreatureWith(target));
    const y0 = pose.y;
    const t0 = performance.now(), dur = 300;
    const lerp = (a: Record<string, number>, b: Record<string, number>, e: number) =>
      Object.fromEntries(Object.keys(b).map((k) => [k, normAngle((a[k] ?? 0) + normAngle(b[k] - (a[k] ?? 0)) * e)]));
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      setCPose({ a: lerp(from.a, target.a, e), s: lerp(from.s, target.s, e), t: lerp(from.t, target.t, e) });
      setPose((p) => ({ ...p, y: y0 + dy * e }));
      animRef.current = k < 1 ? requestAnimationFrame(step) : null;
    };
    animRef.current = requestAnimationFrame(step);
  };
  /** Cambia de criatura y la coloca en el centro del marco. */
  const pickCreature = (id: CreatureId) => {
    stopAnim();
    setCreatureId(id); setCreatureSel(null);
    const set = creatureSettings[id] ?? defaultCreatureSettings(id);
    setPose((p) => ({ ...p, ...defaultCreaturePlacement(CREATURE_BY_ID[id], resolution, set) }));
    setPast([]); setFuture([]);
  };

  const startDrag = (d: Drag) => { dragRef.current = d; setDragging(d.kind); };

  /** ¿Hay modelo (un píxel pintado del sprite) bajo el cursor? Con algo de margen para acertar a zoom bajo. */
  const hitModel = (sx: number, sy: number) => {
    if (!sprite) return false;
    const m = toSprite(sx, sy), { img } = sprite;
    const r = Math.max(0, Math.ceil(3 / view.zoom));
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const ix = Math.floor(m.x - sprite.x) + dx, iy = Math.floor(m.y - sprite.y) + dy;
      if (ix < 0 || iy < 0 || ix >= img.width || iy >= img.height) continue;
      if (img.data[(iy * img.width + ix) * 4 + 3] > 0) return true;
    }
    return false;
  };
  /** ¿Cursor sobre el borde del marco de exportación? (para encuadrar) */
  const hitFrame = (sx: number, sy: number) => {
    const ext = resolution * view.zoom, x0 = view.panX, y0 = view.panY, M = 7;
    const inX = sx > x0 - M && sx < x0 + ext + M, inY = sy > y0 - M && sy < y0 + ext + M;
    return inX && inY && (Math.abs(sx - x0) < M || Math.abs(sx - x0 - ext) < M || Math.abs(sy - y0) < M || Math.abs(sy - y0 - ext) < M);
  };
  /** Articulación (o control) bajo el cursor, según el modelo. */
  const hitHandleAt = (sx: number, sy: number): string | null =>
    kind === "mano" ? hitHand(sx, sy) : kind === "criatura" ? hitCreature(sx, sy) : kind === "objeto" ? (hitPropRoot(sx, sy) ? "root" : null) : hitJoint(sx, sy);

  /** Qué hará arrastrar desde aquí con el botón izquierdo (y texto de ayuda para la barra inferior). */
  type Intent = "pan" | "joint" | "move" | "frame" | "orbit";
  const intentAt = (sx: number, sy: number, alt = false): Intent => {
    if (alt || spaceRef.current) return "pan";
    const h = hitHandleAt(sx, sy);
    if (h === "root") return "move";
    if (h) return "joint";
    if (hitModel(sx, sy)) return "move";
    if (hitFrame(sx, sy)) return "frame";
    return "orbit";
  };
  const modelName = kind === "mano" ? "la mano" : kind === "objeto" ? "el objeto"
    : kind === "criatura" ? `${["serpiente", "arana"].includes(creatureId) ? "la" : "el"} ${cdef.label.toLowerCase()}` : "el maniquí";
  const INTENT_HINT: Record<Intent, string> = {
    pan: "Arrastra para desplazar el lienzo",
    joint: "Arrastra para mover la articulación",
    move: `Arrastra para mover ${modelName} · Botón derecho: girarlo`,
    frame: "Arrastra el marco para encuadrar (lo que quede dentro es lo que se exporta)",
    orbit: `Arrastra para girar la cámara · Botón derecho: girar ${modelName}`,
  };
  const [hint, setHint] = useState<string>(INTENT_HINT.orbit);

  /** Empieza la física (tela, líquido, efectos) mientras se mueve o gira el modelo; al soltar, se congela. */
  const physicsOn = () => { if (physOnMove) { startPhysics(); startFx(); } };

  const onPointerDown = (e: React.PointerEvent) => {
    stopAnim();
    const { x, y } = local(e);
    (e.target as Element).setPointerCapture(e.pointerId);
    if (dragRef.current) return; // ya hay un arrastre con otro botón
    const orbit = (target: Target): Drag => ({
      kind: "rotate", target, lx: x, ly: y, lt: performance.now(), vYaw: 0, vPitch: 0, rawYaw: orientOf(target).yaw, committed: false,
    });

    // Botón central: desplazar el lienzo.
    if (e.button === 1) { startDrag({ kind: "pan", sx: x, sy: y, ox: view.panX, oy: view.panY }); return; }
    // Botón derecho: girar el modelo (en cualquier sitio), con la física activa.
    if (e.button === 2) {
      physicsOn();
      startDrag({ ...orbit("pose"), fx: physOnMove } as Drag);
      return;
    }
    const it = intentAt(x, y, e.altKey);
    if (it === "pan") { startDrag({ kind: "pan", sx: x, sy: y, ox: view.panX, oy: view.panY }); return; }
    if (it === "frame") { startDrag({ kind: "frame", sx: x, sy: y, t0: frameTarget(), px: view.panX, py: view.panY }); return; }
    if (it === "orbit") { startDrag(orbit("camera")); return; }
    if (it === "move") {
      commit();
      physicsOn();
      startDrag({ kind: "move", sx: x, sy: y, ox: pose.x, oy: pose.y, oz: pose.z ?? 0 });
      return;
    }
    // Articulación
    commit();
    if (kind === "criatura") {
      const hit = hitCreature(x, y)!;
      setCreatureSel(hit);
      const h = cHandles.find((q) => q.id === hit)!;
      startDrag(h.joy
        ? { kind: "cjoy", id: hit, sx: x, sy: y, h0: cpose[h.joy.h][hit] ?? 0, v0: h.joy.v ? cpose[h.joy.v][hit] ?? 0 : 0 }
        : { kind: "cbone", id: hit });
      return;
    }
    if (kind === "mano") {
      const hit = hitHand(x, y) as HandBoneId;
      setHandSel(hit);
      startDrag(hit === "palm"
        ? { kind: "hjoy", sx: x, sy: y, angle: handPose.angles.palm, swing: handPose.swing.palm, twist: handPose.twist.palm }
        : { kind: "hbone", id: hit });
      return;
    }
    const hit = hitJoint(x, y) as BoneId;
    setSelected(hit);
    if (hit === "pelvis") {
      startDrag({ kind: "pelvis", sx: x, sy: y, angle: pose.angles.pelvis, swing: pose.swing.pelvis, twist: pose.twist.pelvis });
      return;
    }
    const joy = BONE_BY_ID[hit].joystick;
    startDrag(joy
      ? { kind: "joy", id: joy, sx: x, sy: y, angle: pose.angles[joy], swing: pose.swing[joy], twist: pose.twist[joy] }
      : { kind: "bone", id: hit });
  };

  const CURSOR: Record<Intent, string> = { pan: "grab", joint: "pointer", move: "move", frame: "move", orbit: "grab" };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    const { x, y } = local(e);
    if (!d) {
      const it = intentAt(x, y, e.altKey);
      canvasRef.current!.style.cursor = CURSOR[it];
      if (INTENT_HINT[it] !== hint) setHint(INTENT_HINT[it]);
      return;
    }
    canvasRef.current!.style.cursor = "grabbing";
    if (d.kind === "pan") {
      setView((v) => ({ ...v, panX: Math.round(d.ox + x - d.sx), panY: Math.round(d.oy + y - d.sy) }));
    } else if (d.kind === "frame") {
      // El marco se desplaza sobre la escena (que no se mueve en pantalla), en píxeles enteros del sprite.
      const kx = Math.round((x - d.sx) / view.zoom), ky = Math.round((y - d.sy) / view.zoom);
      const w = viewToWorld(camera, { x: kx, y: ky, z: 0 });
      setCamera((c) => ({ ...c, target: { x: d.t0.x + w.x, y: d.t0.y + w.y, z: d.t0.z + w.z } }));
      setView((v) => ({ ...v, panX: d.px + kx * v.zoom, panY: d.py + ky * v.zoom }));
    } else if (d.kind === "move") {
      // Se mueve en el plano de la pantalla: el desplazamiento se pasa a coordenadas del mundo.
      const w = viewToWorld(camera, { x: (x - d.sx) / view.zoom, y: (y - d.sy) / view.zoom, z: 0 });
      setPose((p) => ({ ...p, x: d.ox + w.x, y: d.oy + w.y, z: d.oz + w.z }));
    } else if (d.kind === "rotate") {
      const dx = x - d.lx, dy = y - d.ly;
      if (dx === 0 && dy === 0) return;
      if (!d.committed) { if (d.target === "pose") commit(); d.committed = true; }
      const cur = orientOf(d.target);
      const now = performance.now();
      const dt = Math.max(1, now - d.lt) / 1000;
      const K = 0.0095; // radianes por píxel de pantalla
      if (d.target === "pose" && kind === "objeto") {
        // Objetos: se giran como una bola bajo la mano, en ejes de la pantalla. Horizontal = ladear a izquierda o
        // derecha, vertical = inclinar hacia delante o atrás (así un vaso se inclina en cualquier dirección).
        // Shift: girar sobre su propio eje.
        if (e.shiftKey) { setPose((p) => ({ ...p, yaw: normAngle(p.yaw + dx * K) })); d.vYaw = 0; d.vPitch = 0; }
        else {
          setPose((p) => ({ ...p, ...tumble(p, camera, dx * K, dy * K) }));
          const cap = 9;
          d.vYaw = Math.max(-cap, Math.min(cap, d.vYaw * 0.5 + ((dx * K) / dt) * 0.5));
          d.vPitch = Math.max(-cap, Math.min(cap, d.vPitch * 0.5 + ((dy * K) / dt) * 0.5));
        }
      } else if (e.shiftKey) {
        // Rotación en el plano: el personaje gira sobre su pelvis; la cámara, sobre el centro del marco.
        const root = kind === "mano" ? handSk.root : kind === "criatura" ? creatureSk.root : skeleton.root;
        const c = d.target === "pose" ? toScreen(root.x, root.y) : toScreen(resolution / 2, resolution / 2);
        const da = normAngle(Math.atan2(y - c.y, x - c.x) - Math.atan2(d.ly - c.y, d.lx - c.x));
        setOrient(d.target, (o) => ({ rotation: normAngle(o.rotation + da) }));
        d.vYaw = 0; d.vPitch = 0;
      } else {
        // Si el maniquí está boca abajo, el giro horizontal se invierte para que siga a la mano.
        const flip = Math.cos(cur.pitch) < 0 ? -1 : 1;
        d.rawYaw = normAngle(d.rawYaw + dx * K * flip);
        // Ctrl: pasos de 15° para un control preciso.
        const snap = Math.PI / 12;
        const yaw = e.ctrlKey || e.metaKey ? Math.round(d.rawYaw / snap) * snap : d.rawYaw;
        setOrient(d.target, (o) => ({ yaw, pitch: clampPitch(o.pitch + dy * K) }));
        const cap = 9;
        d.vYaw = Math.max(-cap, Math.min(cap, d.vYaw * 0.5 + ((dx * K * flip) / dt) * 0.5));
        d.vPitch = Math.max(-cap, Math.min(cap, d.vPitch * 0.5 + ((dy * K) / dt) * 0.5));
        if (e.ctrlKey || e.metaKey) { d.vYaw = 0; d.vPitch = 0; }
      }
      d.lx = x; d.ly = y; d.lt = now;
    } else if (d.kind === "pelvis") {
      // Pelvis: horizontal = girar la cadera, vertical = inclinar adelante/atrás, Shift = ladear.
      const k = 0.01;
      const dx = (x - d.sx) * k, dy = (y - d.sy) * k;
      const side = facingSide(pose, camera);
      setPoseChecked(e.shiftKey
        ? { ...pose, angles: { ...pose.angles, pelvis: normAngle(d.angle + dx * side) } }
        : {
          ...pose,
          twist: { ...pose.twist, pelvis: normAngle(d.twist + dx) },
          swing: { ...pose.swing, pelvis: Math.max(-Math.PI / 2, Math.min(Math.PI / 2, d.swing + dy)) },
        });
    } else if (d.kind === "joy") {
      // Joystick (cadera, hombro, diafragma, muñeca): vertical = adelante/atrás, horizontal = lateral.
      // Shift: horizontal = torsión. Igual en cualquier vista.
      const k = 0.012;
      const side = facingSide(pose, camera);
      setPoseChecked(e.shiftKey
        ? { ...pose, twist: { ...pose.twist, [d.id]: normAngle(d.twist + (x - d.sx) * k * side) } }
        : {
          ...pose,
          angles: { ...pose.angles, [d.id]: normAngle(d.angle - (x - d.sx) * k * side) },
          swing: { ...pose.swing, [d.id]: Math.max(-Math.PI, Math.min(Math.PI, d.swing - (y - d.sy) * k)) },
        });
    } else if (d.kind === "hjoy") {
      // Muñeca: como los rombos del humanoide (vertical = flexión, horizontal = de lado, Shift = girar).
      const k = 0.012;
      const side = (facingSide(pose, camera) as number) * (handSettings.left ? -1 : 1);
      setHandChecked(e.shiftKey
        ? { ...handPose, twist: { ...handPose.twist, palm: d.twist + (x - d.sx) * k * side } }
        : {
          ...handPose,
          angles: { ...handPose.angles, palm: d.angle - (x - d.sx) * k * side },
          swing: { ...handPose.swing, palm: d.swing - (y - d.sy) * k },
        });
    } else if (d.kind === "cjoy") {
      // Rombo de la criatura (base o giro del brazo robótico…): horizontal y vertical, cada uno en su eje.
      const h = cHandles.find((q) => q.id === d.id)!, k = 0.012;
      const next: CreaturePose = { ...cpose, [h.joy!.h]: { ...cpose[h.joy!.h], [d.id]: d.h0 + (x - d.sx) * k } };
      if (h.joy!.v) next[h.joy!.v] = { ...next[h.joy!.v], [d.id]: d.v0 - (y - d.sy) * k };
      setCPose(clampCreature(cdef, next));
    } else if (d.kind === "cbone") {
      // La articulación sigue al cursor; con IK se mueve la cadena entera (pata, cola, cuello…).
      const m = toSprite(x, y);
      const h = cHandles.find((q) => q.id === d.id)!;
      const axes = e.shiftKey ? [h.axes.length > 1 ? h.axes[1] : "s"] : h.axes;
      const chain = creatureChain(cdef, d.id, ik ? h.chain : 1).reverse();
      let next = cpose;
      for (let it = 0; it < (chain.length > 1 ? 6 : 1); it++) {
        for (const id of chain) for (const ax of axes) {
          if (ax === "t") continue;
          const [lo, hi] = boneLimit(cdef.bones.find((b) => b.id === id)!, ax);
          if (lo === hi) continue;
          const sk = solveCreatureWith(next);
          next = clampCreature(cdef, rotateCreatureToward(next, sk, id, sk.bones[d.id].end, m.x, m.y, ax));
        }
      }
      setCPose(next);
    } else if (d.kind === "hbone") {
      // Dedo: la articulación sigue al cursor. En la punta, con IK se dobla el dedo entero.
      const m = toSprite(x, y);
      let next = handPose;
      const chain = ik && d.id.endsWith("3") ? fingerChain(d.id).reverse() : [d.id];
      for (let it = 0; it < (chain.length > 1 ? 6 : 1); it++) {
        for (const id of chain) for (const axis of dragAxes(id, e.shiftKey)) {
          const sk = solveHandWith(next);
          next = clampHand(rotateHandToward(next, sk, id, sk.bones[d.id].end, m.x, m.y, axis, handSettings.left));
        }
      }
      setHandChecked(next);
    } else if (d.kind === "bone") {
      const m = toSprite(x, y);
      const upperId = IK_CHAINS[d.id];
      let next = pose;
      if (ik && upperId) {
        // IK por descenso cíclico de coordenadas (CCD): la muñeca/tobillo sigue al cursor.
        for (let it = 0; it < 8; it++) {
          for (const id of [d.id, upperId]) {
            const sk = solve(next, preset, body, resolution, camera);
            next = clampPose(rotateToward(next, sk, id, sk.bones[d.id].end, m.x, m.y, e.shiftKey));
          }
        }
      } else {
        // La articulación gira el hueso que nace en ella para que apunte al cursor.
        // (Si controla un hueso anterior, como la base del cuello al abdomen, el que sigue al cursor es la propia articulación.)
        const ctrl = BONE_BY_ID[d.id].controls ?? d.id;
        const eff = BONE_BY_ID[ctrl].parent === d.id ? skeleton.bones[ctrl].end : skeleton.bones[d.id].end;
        next = rotateToward(pose, skeleton, ctrl, eff, m.x, m.y, e.shiftKey);
      }
      setPoseChecked(next);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    stopPhysics();
    stopFx();
    const d = dragRef.current;
    dragRef.current = null;
    setDragging(null);
    // Inercia: si se suelta en movimiento, el giro continúa y frena suavemente. Si el modelo se giraba con la física
    // activa, no: se queda congelado en ese instante, igual que al moverlo.
    if (d?.kind === "rotate" && !d.fx && performance.now() - d.lt < 70 && Math.hypot(d.vYaw, d.vPitch) > 0.6) {
      startInertia(d.target, d.vYaw * 0.7, d.vPitch * 0.7);
    }
    const { x, y } = local(e);
    const it = intentAt(x, y, e.altKey);
    canvasRef.current!.style.cursor = CURSOR[it];
    setHint(INTENT_HINT[it]);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    if (hitHandleAt(e.clientX - r.left, e.clientY - r.top)) return;
    snapCamera();
  };

  const onWheel = (e: React.WheelEvent) => {
    const { x, y } = local(e);
    setView((v) => {
      const zoom = Math.max(1, Math.min(64, e.deltaY < 0 ? v.zoom + Math.max(1, Math.round(v.zoom * 0.15)) : v.zoom - Math.max(1, Math.round(v.zoom * 0.15))));
      const k = zoom / v.zoom;
      return { zoom, panX: Math.round(x - (x - v.panX) * k), panY: Math.round(y - (y - v.panY) * k) };
    });
  };

  const zoomBy = (dir: 1 | -1) => {
    const { w, h } = sizeRef.current;
    setView((v) => {
      const zoom = Math.max(1, Math.min(64, v.zoom + dir * Math.max(1, Math.round(v.zoom * 0.25))));
      const k = zoom / v.zoom;
      return { zoom, panX: Math.round(w / 2 - (w / 2 - v.panX) * k), panY: Math.round(h / 2 - (h / 2 - v.panY) * k) };
    });
  };

  // Atajos de teclado
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT" || (e.target as HTMLElement)?.tagName === "SELECT") return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z" && !e.shiftKey) { e.preventDefault(); undo(); return; }
      if ((e.ctrlKey || e.metaKey) && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); return; }
      if (e.ctrlKey || e.metaKey) return;
      if (e.key === " ") { spaceRef.current = true; e.preventDefault(); return; }
      // Flechas: girar la cámara en pasos de 15° (con Shift, 45°).
      const stepA = (e.shiftKey ? 45 : 15) * Math.PI / 180;
      const c = camera;
      if (e.key === "ArrowLeft") { e.preventDefault(); animateTo("camera", c.yaw - stepA, c.pitch); return; }
      if (e.key === "ArrowRight") { e.preventDefault(); animateTo("camera", c.yaw + stepA, c.pitch); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); animateTo("camera", c.yaw, clampPitch(c.pitch - stepA)); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); animateTo("camera", c.yaw, clampPitch(c.pitch + stepA)); return; }
      if (k === "f") { snapCamera(); return; }
      // Q / E: rotar la cámara en el plano de la pantalla.
      if (k === "q" || k === "e") { animateTo("camera", c.yaw, c.pitch, c.rotation + (k === "e" ? stepA : -stepA)); return; }
      if (k === "+" || k === "=") zoomBy(1);
      if (k === "-") zoomBy(-1);
      if (k === "0") fitView(resolution);
      if (k === "g") setShowGrid((s) => !s);
      if (k === "j") setShowJoints((s) => !s);
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.key === " ") spaceRef.current = false; };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKeyUp); };
  });

  // ---------- Acciones ----------
  const changeResolution = (res: number) => {
    const k = res / resolution;
    setCamera((c) => (c.target ? { ...c, target: { x: c.target.x * k, y: c.target.y * k, z: c.target.z * k } } : c));
    setPose((p) => ({ ...p, x: p.x * k, y: p.y * k, z: (p.z ?? 0) * k }));
    setPast([]); setFuture([]);
    setSpill(emptySpill());
    setResolution(res);
    fitView(res);
  };

  const changePreset = (id: PresetId) => {
    if (id === preset) return;
    // Mantener los pies en el mismo suelo.
    const ground = pose.y + legLengthPx(preset, body, resolution);
    const newY = ground - legLengthPx(id, bodies[id], resolution);
    updatePose((p) => ({ ...p, y: newY }));
    setPreset(id);
  };

  const updateBody = (patch: Partial<BodySettings> | ((b: BodySettings) => BodySettings)) => {
    setBodies((all) => ({ ...all, [preset]: typeof patch === "function" ? patch(all[preset]) : { ...all[preset], ...patch } }));
  };

  const resetPose = () => {
    if (kind === "mano") { commit(); setHandPose(defaultHandPose()); setPose((p) => ({ ...p, ...defaultHandPlacement(resolution) })); }
    else if (kind === "criatura") { commit(); setCPose(restCreaturePose(cdef)); setPose((p) => ({ ...p, ...defaultCreaturePlacement(cdef, resolution, cset) })); }
    else if (kind === "objeto") updatePose((p) => ({ ...p, ...defaultPropPlacement(resolution) }));
    else updatePose(() => defaultPose(preset, body, resolution));
  };

  const mirrorPose = () => {
    // Mano: pasa de derecha a izquierda (y al revés). Objeto: se refleja su orientación.
    if (kind === "mano") setHandSettings((s) => ({ ...s, left: !s.left }));
    else if (kind === "criatura") updatePose((p) => ({ ...p, x: resolution - p.x, yaw: normAngle(p.yaw + Math.PI) }));
    else if (kind === "objeto") updatePose((p) => ({ ...p, x: resolution - p.x, yaw: -p.yaw, rotation: -p.rotation }));
    else updatePose((p) => mirror(p, resolution));
  };
  const subjectName = kind === "mano" ? `mano${handSettings.left ? "_izq" : ""}` : kind === "criatura" ? creatureId : kind === "objeto" ? propId : preset;

  const exportPng = () => {
    const frame = renderFrame(renderOpts);
    let sx = 0, sy = 0, sw = resolution, sh = resolution;
    if (exportTrim) {
      let minX = resolution, minY = resolution, maxX = -1, maxY = -1;
      for (let y = 0; y < resolution; y++) for (let x = 0; x < resolution; x++) {
        if (frame.data[(y * resolution + x) * 4 + 3]) {
          minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
      }
      if (maxX >= 0) { sx = minX; sy = minY; sw = maxX - minX + 1; sh = maxY - minY + 1; }
    }
    const src = document.createElement("canvas");
    src.width = resolution; src.height = resolution;
    src.getContext("2d")!.putImageData(frame, 0, 0);
    const out = document.createElement("canvas");
    out.width = sw * exportScale; out.height = sh * exportScale;
    const ctx = out.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, out.width, out.height);
    out.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `spriteposer_${subjectName}_${resolution}px${exportScale > 1 ? `@${exportScale}x` : ""}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, "image/png");
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  };

  const selHandle = selected ? BONE_BY_ID[selected] : null;
  // Hueso que controla la articulación seleccionada (el que nace en ella).
  const selDef = selHandle ? BONE_BY_ID[selHandle.joystick ?? selHandle.controls ?? selHandle.id] : null;
  const toDeg = (r: number) => Math.round((r * 180) / Math.PI);

  return (
    <div className="editor">
      <header className="topbar">
        <div className="brand">SpritePoser</div>
        <div className="topbar-info">
          {resolution}×{resolution}px · zoom {view.zoom}x
        </div>
        <div className="topbar-user">
          <span>{username}</span>
          <button className="btn ghost" onClick={logout}>Salir</button>
        </div>
      </header>

      <div className="workspace">
        <LeftPanel
          kind={kind} onHandPose={applyHandPose}
          creaturePoses={kind === "criatura" ? cdef.poses : undefined} onCreaturePose={applyCreaturePose}
          propGlows={kind === "objeto" && (propSet.glow || !!PROP_BY_ID[propId].billboard)}
          onPose={applyPosePreset}
          light={worldToView(camera, light)} onLight={(v) => setLight(viewToWorld(camera, v))}
          materials={materials} onMaterials={setMaterials}
          emission={emission} onEmission={setEmission}
          palette={palette} style={style} onStyleShaded={() => setStyle("sombreado")}
          outfit={outfit} onOutfit={setOutfit}
          clothFixed={Object.keys(cloth).length > 0} onResetCloth={() => { setCloth({}); setClothPose(undefined); }} physics={physics}
        />
        <div className="stage" ref={wrapRef}>
          <canvas
            ref={canvasRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={onWheel}
            onDoubleClick={onDoubleClick}
            onContextMenu={(e) => e.preventDefault()}
            onPointerLeave={() => setHint("")}
          />
          {hint && !dragging && <div className="stage-hint">{hint}</div>}
          {showHelp ? (
            <div className="help">
              <button className="help-close" onClick={() => setShowHelp(false)} aria-label="Cerrar ayuda">×</button>
              <div><b>Clic izquierdo</b> y arrastrar:</div>
              <div>· sobre una <b>articulación</b> → posarla</div>
              <div>· sobre <b>{modelName}</b> → moverlo</div>
              <div>· en el <b>vacío</b> → girar la cámara</div>
              <div>· en el <b>borde del marco</b> → encuadrar</div>
              <div><b>Clic derecho</b> y arrastrar → girar {modelName} (Shift: {kind === "objeto" ? "sobre su eje" : "en el plano"})</div>
              <div><b>Rueda</b> zoom · <b>Espacio</b> o botón central: desplazar el lienzo</div>
              <div>Al mover o girar, la tela y el líquido se mueven; al soltar, se quedan así.</div>
            </div>
          ) : (
            <button className="help-open btn" onClick={() => setShowHelp(true)} title="Ver controles">?</button>
          )}
        </div>

        <aside className="panel">
          <section>
            <h3>Vista</h3>
            <div className="row">
              <button className="btn" onClick={() => zoomBy(-1)} title="Alejar (-)">−</button>
              <button className="btn" onClick={() => fitView(resolution)} title="Ajustar vista (0)">Ajustar</button>
              <button className="btn" onClick={() => zoomBy(1)} title="Acercar (+)">+</button>
              <button className="btn" onClick={undo} disabled={!past.length} title="Deshacer (Ctrl+Z)">↶</button>
              <button className="btn" onClick={redo} disabled={!future.length} title="Rehacer (Ctrl+Y)">↷</button>
            </div>
            <div className="row">
              <button className="btn" onClick={mirrorPose}>Voltear</button>
              <button className="btn" onClick={resetPose}>Reiniciar pose</button>
            </div>
            <label className="check" title="Al mover o girar el modelo, la tela, el líquido y los efectos reaccionan; al soltar, se quedan así">
              <input type="checkbox" checked={physOnMove} onChange={(e) => setPhysOnMove(e.target.checked)} /> Física al mover y girar
            </label>
            <label className="check" title="Al arrastrar muñecas, tobillos o puntas de los dedos se mueve la extremidad o el dedo entero">
              <input type="checkbox" checked={ik} onChange={(e) => setIk(e.target.checked)} /> IK en {kind === "mano" ? "las puntas de los dedos" : kind === "criatura" ? "patas, colas y cuellos" : "muñecas y tobillos"}
            </label>
            <label className="check"><input type="checkbox" checked={showJoints} onChange={(e) => setShowJoints(e.target.checked)} /> Articulaciones (J)</label>
            <label className="check"><input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} /> Rejilla (G)</label>
          </section>

          <section>
            <h3>Modelo</h3>
            <div className="seg">
              {KINDS.map((k) => (
                <button key={k.id} className={`btn ${kind === k.id ? "active" : ""}`} onClick={() => changeKind(k.id)}>{k.label}</button>
              ))}
            </div>
            {kind === "mano" && (
              <div className="settings">
                <Slider label="Tamaño" value={handSettings.size} min={0.3} max={1.3} step={0.01} def={1}
                  onChange={(v) => setHandSettings((s) => ({ ...s, size: v }))} />
                <Slider label="Grosor" value={handSettings.width} min={0.6} max={1.6} step={0.01} def={1}
                  onChange={(v) => setHandSettings((s) => ({ ...s, width: v }))} />
                <Slider label="Dedos" value={handSettings.fingers} min={0.6} max={1.5} step={0.01} def={1}
                  onChange={(v) => setHandSettings((s) => ({ ...s, fingers: v }))} />
                <div className="seg">
                  <button className={`btn ${!handSettings.left ? "active" : ""}`} onClick={() => setHandSettings((s) => ({ ...s, left: false }))}>Derecha</button>
                  <button className={`btn ${handSettings.left ? "active" : ""}`} onClick={() => setHandSettings((s) => ({ ...s, left: true }))}>Izquierda</button>
                </div>
              </div>
            )}
            {kind === "criatura" && (
              <div className="settings">
                {CREATURE_CATS.map((c) => (
                  <div key={c.id}>
                    <div className="subhead">{c.label}</div>
                    <div className="pose-grid">
                      {CREATURES.filter((q) => q.cat === c.id).map((q) => (
                        <button key={q.id} className={`btn ${creatureId === q.id ? "active" : ""}`} onClick={() => pickCreature(q.id)}>{q.label}</button>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="subhead">{cdef.label}</div>
                <Slider label="Tamaño" value={cset.size} min={0.3} max={1.6} step={0.01} def={1} onChange={(v) => updateCSet({ size: v })} />
                {cdef.colorLabels.map((l, i) => (
                  <label key={l} className="field">
                    <span>{l}</span>
                    <input type="color" value={cset.colors[i]} onChange={(e) => updateCSet({ colors: cset.colors.map((c, j) => (j === i ? e.target.value : c)) })} />
                  </label>
                ))}
                <button className="btn wide" onClick={() => updateCSet(defaultCreatureSettings(creatureId))}>Colores originales</button>
              </div>
            )}
            {kind === "objeto" && (
              <div className="settings">
                {PROP_CATEGORIES.map((c) => (
                  <div key={c.id}>
                    <div className="subhead">{c.label}</div>
                    <div className="pose-grid">
                      {PROPS.filter((p) => p.cat === c.id).map((p) => (
                        <button key={p.id} className={`btn ${propId === p.id ? "active" : ""}`} onClick={() => { killFx(); setPropId(p.id); setPropAnim(restAnim()); setSpill(emptySpill()); }}>{p.label}</button>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="subhead">{PROP_BY_ID[propId].label}</div>
                <Slider label="Tamaño" value={propSet.size} min={0.2} max={1.4} step={0.01} def={1} onChange={(v) => updateProp({ size: v })} />
                <label className="field">
                  <span>{PROP_BY_ID[propId].colorLabel}</span>
                  <input type="color" value={propSet.color} onChange={(e) => updateProp({ color: e.target.value })} />
                </label>
                {PROP_BY_ID[propId].color2Label && (
                  <label className="field">
                    <span>{PROP_BY_ID[propId].color2Label}</span>
                    <input type="color" value={propSet.color2} onChange={(e) => updateProp({ color2: e.target.value })} />
                  </label>
                )}
                {PROP_BY_ID[propId].liquid && (
                  <>
                    <Slider label="Líquido" value={propSet.fill} min={0} max={1} step={0.01} def={0.6} onChange={(v) => updateProp({ fill: v })} />
                    {PROP_BY_ID[propId].corked && (
                      <label className="check" title="Sin tapón, el líquido se derrama al inclinar el recipiente">
                        <input type="checkbox" checked={propSet.cork} onChange={(e) => updateProp({ cork: e.target.checked })} /> Con tapón
                      </label>
                    )}
                    <div className="row">
                      <button className="btn" onClick={() => updateProp({ fill: 1 })} title="Llenar hasta arriba (si está inclinado, lo que no quepa se derrama)">Rellenar</button>
                      <button className="btn" onClick={() => updateProp({ fill: 0 })}>Vaciar</button>
                      <button className="btn" disabled={!spill.drops.length && !spill.puddles.length} onClick={() => setSpill(emptySpill())}>Limpiar charco</button>
                    </div>
                    <p className="muted small">
                      El líquido siempre queda horizontal: inclina el recipiente (botón derecho) y, si está abierto, se derrama por
                      el borde. Al moverlo o girarlo se agita, salpica si está muy lleno y las gotas forman charcos. Al soltar se
                      congela: las gotas se quedan suspendidas en el aire.
                    </p>
                  </>
                )}
                {PROP_BY_ID[propId].canGlow && (
                  <label className="check">
                    <input type="checkbox" checked={propSet.glow} onChange={(e) => updateProp({ glow: e.target.checked })} />
                    {PROP_BY_ID[propId].liquid ? "Líquido luminoso" : "Brilla (material Luz)"}
                  </label>
                )}
                <div className="row">
                  {PROP_BY_ID[propId].seeded && <button className="btn" onClick={() => updateProp({ seed: propSet.seed + 1 })}>Otra forma</button>}
                  <button className="btn" onClick={() => { killFx(); updateProp(defaultPropSettings(propId)); setPropAnim(restAnim()); }}>Restablecer</button>
                </div>
                {animated && (
                  <p className="muted small">
                    Muévelo o gíralo para animarlo{propId === "llama" ? " (la llama se inclina y se estira con el movimiento)" : propId === "burbuja" ? " (la pompa se deforma)" : propId === "rayo" ? " (cada descarga es distinta)" : " (el líquido hace olas)"}; al soltar se queda en ese fotograma.
                  </p>
                )}
              </div>
            )}
          </section>

          {kind === "humano" && (
          <section>
            <h3>Maniquí</h3>
            <div className="seg">
              {PRESETS.map((p) => (
                <button key={p.id} className={`btn ${preset === p.id ? "active" : ""}`} onClick={() => changePreset(p.id)}>{p.label}</button>
              ))}
            </div>
            <button className={`btn wide ${showSettings ? "active" : ""}`} onClick={() => setShowSettings((s) => !s)}>
              ⚙ Ajustes del maniquí {showSettings ? "▴" : "▾"}
            </button>
            {showSettings && (
              <div className="settings">
                <Slider label="Altura" value={body.height} min={0.4} max={1.15} step={0.01} onChange={(v) => updateBody({ height: v })} def={1} />
                <Slider label="Anchura" value={body.width} min={0.5} max={2} step={0.01} onChange={(v) => updateBody({ width: v })} def={1} />
                {preset === "mujer" && (
                  <>
                    <Slider label="Busto" value={body.bust} min={0} max={2} step={0.01} onChange={(v) => updateBody({ bust: v })} def={1} />
                    <Slider label="Altura busto" value={body.bustLift} min={-1} max={1} step={0.01} onChange={(v) => updateBody({ bustLift: v })} def={0} />
                  </>
                )}
                <Slider label="Musculatura" value={body.muscle} min={-1} max={1} step={0.01} onChange={(v) => updateBody({ muscle: v })} def={0} />
                <Slider label="Glúteos" value={body.glutes} min={0} max={2} step={0.01} onChange={(v) => updateBody({ glutes: v })}
                  def={defaultBody(preset).glutes} />
                <div className="subhead">Partes del cuerpo</div>
                {SIZE_GROUPS.map((g) => (
                  <Slider key={g.id} label={g.label} value={body.groups[g.id]} min={0.3} max={2.5} step={0.01} def={1}
                    onChange={(v) => updateBody((b) => ({ ...b, groups: { ...b.groups, [g.id]: v } }))} />
                ))}
                <button className="btn wide" onClick={() => updateBody(defaultBody(preset))}>Restablecer {PRESETS.find((p) => p.id === preset)!.label.toLowerCase()}</button>
              </div>
            )}
          </section>
          )}

          <section>
            <h3>{kind === "objeto" ? "Orientación" : "Pose"}</h3>
            {kind === "criatura" && (
              <>
                <p className="muted">Gírala con el botón derecho (Shift: en el plano) y usa Voltear para que mire al otro lado.</p>
                <button className="btn wide" onClick={() => animateTo("pose", 0, 0, 0)}>Enderezar</button>
              </>
            )}
            {kind !== "objeto" && kind !== "criatura" && <>
            <div className="subhead">Hacia dónde mira</div>
            <div className="dirs">
              {DIRECTIONS.map((dir) => (
                <button key={dir.deg} title={`${dir.name} (${dir.deg}°)`}
                  className={`btn ${Math.abs(normAngle(pose.yaw - (dir.deg * Math.PI) / 180)) < 0.01 ? "active" : ""}`}
                  onClick={() => animateTo("pose", (dir.deg * Math.PI) / 180, pose.pitch)}>{dir.label}</button>
              ))}
            </div>
            <div className="subhead">Postura</div>
            <div className="seg postures">
              {POSTURES.map((p) => (
                <button key={p.deg} title={p.name}
                  className={`btn ${Math.abs(normAngle(pose.rotation - (p.deg * Math.PI) / 180)) < 0.01 ? "active" : ""}`}
                  onClick={() => animateTo("pose", pose.yaw, pose.pitch, (p.deg * Math.PI) / 180)}>{p.label}</button>
              ))}
            </div>
            </>}
            {kind === "objeto" && (
              <>
                <p className="muted">Arrástralo para moverlo y gíralo con el botón derecho: en horizontal se ladea, en vertical se inclina (Shift: gira sobre su eje).</p>
                <button className="btn wide" onClick={() => animateTo("pose", 0, 0, 0)}>Enderezar</button>
              </>
            )}
            <details className="fine">
              <summary>Ajuste fino de la orientación</summary>
              <Slider label={kind === "objeto" ? "Sobre su eje" : "Giro"} value={toDeg(pose.yaw)} min={-180} max={180} step={1} unit="°" def={0}
                onChange={(v) => setPose((p) => ({ ...p, yaw: (v * Math.PI) / 180 }))} onStart={commit} />
              <Slider label="Inclinación" value={toDeg(pose.pitch)} min={-180} max={180} step={1} unit="°" def={0}
                onChange={(v) => setPose((p) => ({ ...p, pitch: (v * Math.PI) / 180 }))} onStart={commit} />
              <Slider label={kind === "objeto" ? "Ladeo" : "Rotación"} value={toDeg(pose.rotation)} min={-180} max={180} step={1} unit="°" def={0}
                onChange={(v) => setPose((p) => ({ ...p, rotation: (v * Math.PI) / 180 }))} onStart={commit} />
            </details>
            {kind === "criatura" && (() => {
              const b = creatureSel ? cdef.bones.find((q) => q.id === creatureSel) : null;
              return (
                <>
                  <div className="subhead">{b ? b.label : "Articulación"}</div>
                  {b ? (["a", "s", "t"] as const).map((ax) => {
                    const [lo, hi] = boneLimit(b, ax);
                    if (lo === hi) return null;
                    return (
                      <Slider key={ax} label={ax === "a" ? "Doblar" : ax === "s" ? "De lado" : "Girar"} value={toDeg(cpose[ax][b.id] ?? 0)} min={lo} max={hi} step={1} unit="°"
                        def={b.rest[ax === "a" ? 0 : ax === "s" ? 1 : 2]} onStart={commit}
                        onChange={(v) => setCPose(clampCreature(cdef, { ...cpose, [ax]: { ...cpose[ax], [b.id]: (v * Math.PI) / 180 } }))} />
                    );
                  }) : (
                    <p className="muted">Pulsa una articulación para seleccionarla. Arrastra las puntas (patas, cola, cabeza) para mover la cadena entera; con Shift se mueven de lado.</p>
                  )}
                </>
              );
            })()}
            {kind === "mano" && (
              <>
                <div className="subhead">{handSel ? HAND_BONE_BY_ID[handSel].label : "Articulación"}</div>
                {handSel ? (
                  (["angles", "swing", "twist"] as const).map((k) => {
                    const lim = HAND_BONE_BY_ID[handSel].lim[k === "angles" ? "a" : k === "swing" ? "s" : "t"];
                    if (lim[0] === lim[1]) return null;
                    return (
                      <Slider key={k} label={k === "angles" ? "Abrir/cerrar" : k === "swing" ? "Flexión" : "Torsión"}
                        value={toDeg(handPose[k][handSel])} min={lim[0]} max={lim[1]} step={1} unit="°" onStart={commit}
                        onChange={(v) => setHandChecked({ ...handPose, [k]: { ...handPose[k], [handSel]: (v * Math.PI) / 180 } })} />
                    );
                  })
                ) : (
                  <p className="muted">Pulsa una articulación de los dedos para seleccionarla. Arrastra la punta de un dedo para doblarlo entero (IK) y el rombo de la muñeca para girarla (Shift: torcer).</p>
                )}
              </>
            )}
            {kind === "humano" && <div className="subhead">{selHandle ? selHandle.handle ?? selHandle.label : "Articulación"}</div>}
            {kind !== "humano" ? null : selDef ? (
              <>
                {(["angles", "swing", "twist"] as const).map((k) => {
                  const lim = jointLimits(selDef.id)?.[k === "angles" ? "a" : k === "swing" ? "s" : "t"];
                  return (
                    <Slider key={k} label={k === "angles" ? "Lateral" : k === "swing" ? "Adelante/atrás" : "Torsión"}
                      value={toDeg(pose[k][selDef.id])} min={lim ? Math.ceil(toDeg(lim[0])) : -180} max={lim ? Math.floor(toDeg(lim[1])) : 180}
                      step={1} unit="°" def={k === "twist" ? 0 : undefined} onStart={commit}
                      onChange={(v) => setPoseChecked({ ...pose, [k]: { ...pose[k], [selDef.id]: (v * Math.PI) / 180 } })} />
                  );
                })}
              </>
            ) : (
              <p className="muted">Pulsa una articulación para seleccionarla. Rombos (caderas, hombros, diafragma y manos): arriba/abajo gira hacia delante/atrás, izquierda/derecha de lado y con Shift tuerce. Anillo azul de la pelvis: gira (horizontal), inclina (vertical) o ladea (Shift) la cadera.</p>
            )}
          </section>

          <section>
            <h3>Cámara</h3>
            <div className="seg wrap">
              {CAMERA_VIEWS.map((v) => {
                const on = Math.abs(normAngle(camera.yaw - (v.yaw * Math.PI) / 180)) < 0.01 && Math.abs(normAngle(camera.pitch - (v.pitch * Math.PI) / 180)) < 0.01 && Math.abs(camera.rotation) < 0.01;
                return <button key={v.label} title={v.title} className={`btn ${on ? "active" : ""}`} onClick={() => animateTo("camera", (v.yaw * Math.PI) / 180, (v.pitch * Math.PI) / 180, 0)}>{v.label}</button>;
              })}
            </div>
            <button className="btn wide" disabled={!camera.target} onClick={() => setCamera((c) => ({ ...c, target: undefined }))} title="Vuelve a poner el marco donde estaba al principio">Centrar encuadre</button>
            <p className="muted small">Arrastra en el vacío para girarla y el borde amarillo del marco para encuadrar.</p>
            <details className="fine">
              <summary>Ajuste fino</summary>
              <Slider label="Giro" value={toDeg(camera.yaw)} min={-180} max={180} step={1} unit="°" def={0}
                onChange={(v) => setCamera((c) => ({ ...c, yaw: (v * Math.PI) / 180 }))} />
              <Slider label="Elevación" value={toDeg(camera.pitch)} min={-180} max={180} step={1} unit="°" def={0}
                onChange={(v) => setCamera((c) => ({ ...c, pitch: (v * Math.PI) / 180 }))} />
              <Slider label="Rotación" value={toDeg(camera.rotation)} min={-180} max={180} step={1} unit="°" def={0}
                onChange={(v) => setCamera((c) => ({ ...c, rotation: (v * Math.PI) / 180 }))} />
            </details>
          </section>

          <section>
            <h3>Estilo</h3>
            <label className="field">
              <span>Resolución</span>
              <select value={resolution} onChange={(e) => changeResolution(Number(e.target.value))}>
                {RESOLUTIONS.map((r) => <option key={r} value={r}>{r} × {r}</option>)}
              </select>
            </label>
            <div className="seg wrap">
              {STYLES.map((s) => (
                <button key={s.id} className={`btn ${style === s.id ? "active" : ""}`} onClick={() => setStyle(s.id)}>{s.label}</button>
              ))}
            </div>
            <div className="palettes">
              {PALETTES.map((p) => (
                <button key={p.id} className={`swatch ${paletteId === p.id ? "active" : ""}`} onClick={() => setPaletteId(p.id)} title={p.label}>
                  {p.colors.map((c, i) => <i key={i} style={{ background: c }} />)}
                </button>
              ))}
            </div>
            <div className="subhead">Shader</div>
            <div className="pose-grid">
              {SHADER_PRESETS.map((p) => (
                <button key={p.id} title={p.hint} className={`btn ${shader.id === p.id ? "active" : ""}`}
                  onClick={() => { setShader(shaderPreset(p.id)); setStyle("sombreado"); }}>{p.label}</button>
              ))}
            </div>
            <p className="muted small">{SHADER_PRESETS.find((p) => p.id === shader.id)?.hint ?? "Ajustes propios."}</p>
            <label className="check" title="Sombra bajo la figura (se exporta con el sprite)">
              <input type="checkbox" checked={groundShadow} onChange={(e) => setGroundShadow(e.target.checked)} /> Sombra en el suelo
            </label>
            <details className="fine">
              <summary>Ajustes del shader</summary>
              <Slider label="Tonos" value={shader.tones} min={2} max={6} step={1} def={3} onChange={(v) => tweakShader({ tones: v })} />
              <Slider label="Matiz" value={shader.hueShift} min={0} max={1} step={0.01} def={0} onChange={(v) => tweakShader({ hueShift: v })} />
              <Slider label="Contraste" value={shader.contrast} min={0.4} max={1.6} step={0.01} def={1} onChange={(v) => tweakShader({ contrast: v })} />
              <Slider label="Exposición" value={shader.exposure} min={-0.5} max={0.5} step={0.01} def={0} onChange={(v) => tweakShader({ exposure: v })} />
              <label className="field">
                <span>Tramado</span>
                <select value={shader.dither} onChange={(e) => tweakShader({ dither: e.target.value as DitherMode })}>
                  <option value="ninguno">Ninguno</option><option value="bayer">Bayer (ordenado)</option><option value="ruido">Ruido</option><option value="lineas">Líneas (grabado)</option>
                </select>
              </label>
              {shader.dither !== "ninguno" && <Slider label="Ancho tramado" value={shader.ditherWidth} min={0} max={1} step={0.01} def={0.4} onChange={(v) => tweakShader({ ditherWidth: v })} />}
              <label className="field">
                <span>Contorno</span>
                <select value={shader.outline} onChange={(e) => tweakShader({ outline: e.target.value as OutlineMode })}>
                  <option value="negro">Negro</option><option value="selectivo">Selectivo (del color)</option><option value="suave">Suave</option><option value="ninguno">Sin contorno</option>
                </select>
              </label>
              <label className="check"><input type="checkbox" checked={shader.inner} onChange={(e) => tweakShader({ inner: e.target.checked })} /> Líneas interiores</label>
              <Slider label="Luz de borde" value={shader.rim} min={0} max={1} step={0.01} def={0} onChange={(v) => tweakShader({ rim: v })} />
              <Slider label="Oclusión" value={shader.ao} min={0} max={1} step={0.01} def={0} onChange={(v) => tweakShader({ ao: v })} />
              <Slider label="Pincelada" value={shader.texture} min={0} max={1} step={0.01} def={0} onChange={(v) => tweakShader({ texture: v })} />
              <Slider label="Brillos" value={shader.highlight} min={0} max={1} step={0.01} def={0.3} onChange={(v) => tweakShader({ highlight: v })} />
              <label className="field">
                <span>Paleta limitada</span>
                <select value={shader.limit} onChange={(e) => tweakShader({ limit: e.target.value as LimitPalette })}>
                  {LIMIT_OPTIONS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                </select>
              </label>
            </details>
          </section>

          <section>
            <h3>Exportar</h3>
            <label className="field">
              <span>Escala</span>
              <select value={exportScale} onChange={(e) => setExportScale(Number(e.target.value))}>
                {[1, 2, 4, 8, 16].map((s) => <option key={s} value={s}>{s}x</option>)}
              </select>
            </label>
            <label className="check"><input type="checkbox" checked={exportTrim} onChange={(e) => setExportTrim(e.target.checked)} /> Recortar al contenido</label>
            <button className="btn primary wide" onClick={exportPng}>Exportar PNG</button>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Slider(props: {
  label: string; value: number; min: number; max: number; step: number; def?: number; unit?: string;
  onChange: (v: number) => void; onStart?: () => void;
}) {
  const { label, value, min, max, step, def, unit, onChange, onStart } = props;
  const shown = step >= 1 ? `${Math.round(value)}${unit ?? ""}` : `${Math.round(value * 100)}%`;
  return (
    <label className="slider" onDoubleClick={() => def !== undefined && (onStart?.(), onChange(def))} title="Doble clic para restablecer">
      <span className="slider-label">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value}
        onPointerDown={onStart} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="slider-value">{shown}</span>
    </label>
  );
}
