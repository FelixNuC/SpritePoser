"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BONES, BONE_BY_ID, PRESETS, SIZE_GROUPS,
  type BodySettings, type BoneId, type Camera, type Orientation, type Pose, type PosePresetId, type PresetId, type Vec3,
  defaultBody, defaultCamera, defaultPose, facingSide, feetBottom, legLengthPx, mirrorPose as mirror, normAngle, presetAngles,
  rotateToward, solve, viewToWorld, worldToView,
} from "@/lib/mannequin/model";
import { DEFAULT_LIGHT, PALETTES, STYLES, defaultMaterials, renderFrame, renderSprite, type StyleId } from "@/lib/mannequin/render";
import LeftPanel from "@/components/LeftPanel";
import { emptyOutfit, type ItemId, type Outfit } from "@/lib/mannequin/equipment";
import { clothPositions, isCloth, rigFor, simStep, toLocal } from "@/lib/mannequin/cloth";

const RESOLUTIONS = [16, 24, 32, 48, 64, 96, 128, 256];
type Tool = "pose" | "move" | "rotate" | "pan";
const TOOLS: { id: Tool; label: string; key: string; hint: string }[] = [
  { id: "pose", label: "Articular", key: "A", hint: "Arrastra una articulación para moverla · arrastra fuera de ellas para girar la cámara" },
  { id: "move", label: "Mover", key: "M", hint: "Arrastra para mover el maniquí" },
  { id: "rotate", label: "Rotar", key: "R", hint: "Arrastra para girar el maniquí (no la cámara; Shift: rotar en el plano)" },
  { id: "pan", label: "Vista", key: "H", hint: "Arrastra para desplazar la vista" },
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
  | { kind: "joy"; id: BoneId; sx: number; sy: number; angle: number; swing: number }
  | { kind: "pelvis"; sx: number; sy: number; angle: number; swing: number; twist: number }
  | { kind: "move"; sx: number; sy: number; ox: number; oy: number; oz: number }
  | {
      kind: "rotate"; target: Target; lx: number; ly: number; lt: number; vYaw: number; vPitch: number;
      rawYaw: number; committed: boolean;
    }
  | { kind: "pan"; sx: number; sy: number; ox: number; oy: number };

/** Qué se gira: la cámara (toda la escena) o el personaje (su orientación en el mundo). */
type Target = "camera" | "pose";

const allBodies = () =>
  Object.fromEntries(PRESETS.map((p) => [p.id, defaultBody(p.id)])) as Record<PresetId, BodySettings>;

export default function Editor({ username }: { username: string }) {
  const [resolution, setResolution] = useState(64);
  const [style, setStyle] = useState<StyleId>("sombreado");
  const [paletteId, setPaletteId] = useState(PALETTES[0].id);
  const [preset, setPreset] = useState<PresetId>("hombre");
  const [bodies, setBodies] = useState(allBodies);
  const body = bodies[preset];
  const [pose, setPose] = useState<Pose>(() => defaultPose("hombre", defaultBody("hombre"), 64));
  const [selected, setSelected] = useState<BoneId | null>(null);
  const [tool, setTool] = useState<Tool>("pose");
  const [showGrid, setShowGrid] = useState(true);
  const [showJoints, setShowJoints] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [ik, setIk] = useState(true);
  const [camera, setCamera] = useState<Camera>(defaultCamera);
  const [light, setLight] = useState<Vec3>(DEFAULT_LIGHT); // en el mundo
  const [materials, setMaterials] = useState(defaultMaterials);
  const [outfit, setOutfitRaw] = useState<Outfit>(emptyOutfit);
  // Forma de cada tela fijada con la física (coordenadas locales del personaje).
  const [cloth, setCloth] = useState<Partial<Record<ItemId, Float32Array>>>({});
  const setOutfit = (o: Outfit) => {
    setOutfitRaw(o);
    setCloth((c) => Object.fromEntries(Object.entries(c).filter(([k]) => o.items.includes(k as ItemId))));
  };
  const [view, setView] = useState<View>({ zoom: 8, panX: 0, panY: 0 });
  const [exportScale, setExportScale] = useState(1);
  const [exportTrim, setExportTrim] = useState(false);
  const [past, setPast] = useState<Pose[]>([]);
  const [future, setFuture] = useState<Pose[]>([]);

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
    () => ({ resolution, preset, body, pose, style, palette, light, materials, camera, outfit, cloth }),
    [resolution, preset, body, pose, style, palette, light, materials, camera, outfit, cloth],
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
    // Marco de exportación
    ctx.strokeStyle = "rgba(255,204,0,0.7)";
    ctx.lineWidth = 1;
    ctx.strokeRect(panX - 0.5, panY - 0.5, ext + 1, ext + 1);
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,204,0,0.85)";
    ctx.textBaseline = "bottom";
    ctx.fillText(`${resolution} × ${resolution}`, panX, panY - 4);

    if (showJoints) {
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
  }, [sprite, size, view, resolution, showGrid, showJoints, skeleton, selected, toScreen]);

  useEffect(() => { draw(); }, [draw]);

  // ---------- Historial ----------
  const commit = useCallback(() => {
    setPast((p) => [...p.slice(-99), pose]);
    setFuture([]);
  }, [pose]);
  const undo = useCallback(() => {
    if (!past.length) return;
    if (animRef.current !== null) { cancelAnimationFrame(animRef.current); animRef.current = null; }
    setFuture((f) => [pose, ...f]);
    setPose(past[past.length - 1]);
    setPast(past.slice(0, -1));
  }, [past, pose]);
  const redo = useCallback(() => {
    if (!future.length) return;
    if (animRef.current !== null) { cancelAnimationFrame(animRef.current); animRef.current = null; }
    setPast((p) => [...p, pose]);
    setPose(future[0]);
    setFuture(future.slice(1));
  }, [future, pose]);
  const updatePose = (fn: (p: Pose) => Pose) => { commit(); setPose(fn); };

  // ---------- Interacción ----------
  const local = (e: React.PointerEvent | React.WheelEvent | React.MouseEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toSprite = (sx: number, sy: number) => ({ x: (sx - view.panX) / view.zoom, y: (sy - view.panY) / view.zoom });

  const hitJoint = (sx: number, sy: number): BoneId | "root" | null => {
    if (!showJoints) return null;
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

  // ---------- Física de la tela (mientras se mantiene el botón derecho) ----------
  const simInputs = useRef({ pose, preset, body, resolution, outfit, cloth });
  simInputs.current = { pose, preset, body, resolution, outfit, cloth };
  const physRef = useRef<{ raf: number; last: number; sim: Partial<Record<ItemId, { P: Float64Array; prev: Float64Array }>> } | null>(null);
  const [physics, setPhysics] = useState(false);

  const startPhysics = () => {
    if (physRef.current) return;
    const items = simInputs.current.outfit.items.filter(isCloth);
    if (!items.length) return;
    const st = { raf: 0, last: performance.now(), sim: {} as Partial<Record<ItemId, { P: Float64Array; prev: Float64Array }>> };
    physRef.current = st;
    setPhysics(true);
    const frame = (t: number) => {
      const { pose: p, preset: pr, body: b, resolution: res, outfit: o, cloth: saved } = simInputs.current;
      const sk = solve(p, pr, b, res);
      const next: Partial<Record<ItemId, Float32Array>> = {};
      const dt = Math.min(1 / 30, Math.max(1 / 240, (t - st.last) / 1000));
      st.last = t;
      for (const item of o.items.filter(isCloth)) {
        const rig = rigFor(item, sk);
        if (!rig) continue;
        let s = st.sim[item];
        if (!s || s.P.length !== rig.rest.length) {
          const P = clothPositions(rig, p, saved[item]);
          s = st.sim[item] = { P, prev: Float64Array.from(P) };
        }
        // Varios subpasos por fotograma para que la tela sea estable.
        for (let k = 0; k < 4; k++) simStep(rig, s.P, s.prev, dt / 4);
        next[item] = toLocal(p, rig.U, s.P);
      }
      setCloth((c) => ({ ...c, ...next }));
      st.raf = requestAnimationFrame(frame);
    };
    st.raf = requestAnimationFrame(frame);
  };
  const stopPhysics = () => {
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
      setOrient(target, (o) => ({ yaw: normAngle(o.yaw + vYaw * dt), pitch: clampPitch(o.pitch + vPitch * dt) }));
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

  const startDrag = (d: Drag) => { dragRef.current = d; setDragging(d.kind); };

  const onPointerDown = (e: React.PointerEvent) => {
    stopAnim();
    const { x, y } = local(e);
    (e.target as Element).setPointerCapture(e.pointerId);
    const orbit = (target: Target): Drag => ({
      kind: "rotate", target, lx: x, ly: y, lt: performance.now(), vYaw: 0, vPitch: 0, rawYaw: orientOf(target).yaw, committed: false,
    });

    // Botón derecho: mover el maniquí con la física de la tela activa (al soltar, la tela se queda así).
    if (e.button === 2) {
      startPhysics();
      if (!dragRef.current) {
        commit();
        startDrag({ kind: "move", sx: x, sy: y, ox: pose.x, oy: pose.y, oz: pose.z ?? 0 });
      }
      return;
    }
    // Desplazar la vista: botón central, Alt, Espacio o herramienta Vista.
    if (e.button === 1 || tool === "pan" || e.altKey || spaceRef.current) {
      startDrag({ kind: "pan", sx: x, sy: y, ox: view.panX, oy: view.panY });
      return;
    }
    if (tool === "pose") {
      const hit = hitJoint(x, y);
      if (hit === "root") {
        commit();
        startDrag({ kind: "move", sx: x, sy: y, ox: pose.x, oy: pose.y, oz: pose.z ?? 0 });
      } else if (hit) {
        commit();
        setSelected(hit);
        if (hit === "pelvis") {
          startDrag({ kind: "pelvis", sx: x, sy: y, angle: pose.angles.pelvis, swing: pose.swing.pelvis, twist: pose.twist.pelvis });
          return;
        }
        const joy = BONE_BY_ID[hit].joystick;
        startDrag(joy
          ? { kind: "joy", id: joy, sx: x, sy: y, angle: pose.angles[joy], swing: pose.swing[joy] }
          : { kind: "bone", id: hit });
      } else {
        startDrag(orbit("camera"));
      }
    } else if (tool === "move") {
      commit();
      startDrag({ kind: "move", sx: x, sy: y, ox: pose.x, oy: pose.y, oz: pose.z ?? 0 });
    } else if (tool === "rotate") {
      startDrag(orbit("pose"));
    }
  };

  const cursorFor = (x: number, y: number) => {
    if (dragging === "pan" || dragging === "rotate") return "grabbing";
    if (dragging) return "grabbing";
    if (tool === "pan" || spaceRef.current) return "grab";
    if (tool === "move") return "move";
    if (tool === "pose") {
      const hit = hitJoint(x, y);
      if (hit === "root") return "move";
      if (hit) return "pointer";
    }
    return "grab";
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    const { x, y } = local(e);
    canvasRef.current!.style.cursor = cursorFor(x, y);
    // Botón derecho pulsado mientras se arrastra con el izquierdo: física activa solo mientras se mantenga.
    if (e.buttons & 2) startPhysics(); else stopPhysics();
    if (!d) return;
    if (d.kind === "pan") {
      setView((v) => ({ ...v, panX: Math.round(d.ox + x - d.sx), panY: Math.round(d.oy + y - d.sy) }));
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
      if (e.shiftKey) {
        // Rotación en el plano: el personaje gira sobre su pelvis; la cámara, sobre el centro del marco.
        const c = d.target === "pose" ? toScreen(skeleton.root.x, skeleton.root.y) : toScreen(resolution / 2, resolution / 2);
        const da = normAngle(Math.atan2(y - c.y, x - c.x) - Math.atan2(d.ly - c.y, d.lx - c.x));
        setOrient(d.target, (o) => ({ rotation: normAngle(o.rotation + da) }));
        d.vYaw = 0; d.vPitch = 0;
      } else {
        const K = 0.0095; // radianes por píxel de pantalla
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
      setPose((ps) => e.shiftKey
        ? { ...ps, angles: { ...ps.angles, pelvis: normAngle(d.angle + dx * side) } }
        : {
          ...ps,
          twist: { ...ps.twist, pelvis: normAngle(d.twist + dx) },
          swing: { ...ps.swing, pelvis: Math.max(-Math.PI / 2, Math.min(Math.PI / 2, d.swing + dy)) },
        });
    } else if (d.kind === "joy") {
      // Joystick (cadera/hombro): vertical = adelante/atrás, horizontal = abrir/cerrar. Igual en cualquier vista.
      const k = 0.012;
      const side = facingSide(pose, camera);
      setPose((ps) => ({
        ...ps,
        angles: { ...ps.angles, [d.id]: normAngle(d.angle - (x - d.sx) * k * side) },
        swing: { ...ps.swing, [d.id]: Math.max(-Math.PI, Math.min(Math.PI, d.swing - (y - d.sy) * k)) },
      }));
    } else if (d.kind === "bone") {
      const m = toSprite(x, y);
      const upperId = IK_CHAINS[d.id];
      let next = pose;
      if (ik && upperId) {
        // IK por descenso cíclico de coordenadas (CCD): la muñeca/tobillo sigue al cursor.
        for (let it = 0; it < 8; it++) {
          for (const id of [d.id, upperId]) {
            const sk = solve(next, preset, body, resolution, camera);
            next = rotateToward(next, sk, id, sk.bones[d.id].end, m.x, m.y, e.shiftKey);
          }
        }
      } else {
        // La articulación gira el hueso que nace en ella para que apunte al cursor.
        const ctrl = BONE_BY_ID[d.id].controls ?? d.id;
        next = rotateToward(pose, skeleton, ctrl, skeleton.bones[ctrl].end, m.x, m.y, e.shiftKey);
      }
      setPose(next);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    stopPhysics();
    const d = dragRef.current;
    dragRef.current = null;
    setDragging(null);
    // Inercia: si se suelta en movimiento, el giro continúa y frena suavemente.
    if (d?.kind === "rotate" && performance.now() - d.lt < 70 && Math.hypot(d.vYaw, d.vPitch) > 0.6) {
      startInertia(d.target, d.vYaw * 0.7, d.vPitch * 0.7);
    }
    const { x, y } = local(e);
    canvasRef.current!.style.cursor = cursorFor(x, y);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    if (tool === "pose" && hitJoint(e.clientX - r.left, e.clientY - r.top)) return;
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
      const t = TOOLS.find((t) => t.key.toLowerCase() === k);
      if (t) setTool(t.id);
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
    setPose((p) => ({ ...p, x: p.x * k, y: p.y * k, z: (p.z ?? 0) * k }));
    setPast([]); setFuture([]);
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

  const resetPose = () => updatePose(() => defaultPose(preset, body, resolution));

  const mirrorPose = () => updatePose((p) => mirror(p, resolution));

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
      a.download = `spriteposer_${preset}_${resolution}px${exportScale > 1 ? `@${exportScale}x` : ""}.png`;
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
          {resolution}×{resolution}px · zoom {view.zoom}x · {TOOLS.find((t) => t.id === tool)!.hint}
        </div>
        <div className="topbar-user">
          <span>{username}</span>
          <button className="btn ghost" onClick={logout}>Salir</button>
        </div>
      </header>

      <div className="workspace">
        <LeftPanel
          onPose={applyPosePreset}
          light={worldToView(camera, light)} onLight={(v) => setLight(viewToWorld(camera, v))}
          materials={materials} onMaterials={setMaterials}
          palette={palette} style={style} onStyleShaded={() => setStyle("sombreado")}
          outfit={outfit} onOutfit={setOutfit}
          clothFixed={Object.keys(cloth).length > 0} onResetCloth={() => setCloth({})} physics={physics}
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
          />
          {showHelp ? (
            <div className="help">
              <button className="help-close" onClick={() => setShowHelp(false)} aria-label="Cerrar ayuda">×</button>
              <div><b>Arrastrar articulación</b> moverla</div>
              <div><b>Arrastrar fuera</b> girar la cámara · herramienta <b>Rotar</b>: girar el maniquí</div>
              <div><b>Shift</b> + arrastrar o <b>Q / E</b>: rotar en el plano · <b>Ctrl</b>: pasos de 15°</div>
              <div><b>Botón derecho</b> + arrastrar: mover con física de la tela (al soltar, se queda así)</div>
              <div><b>Botón central / Espacio / Alt</b> desplazar vista</div>
              <div><b>Rueda</b> zoom · <b>Doble clic</b> o <b>F</b> enderezar la cámara</div>
              <div><b>← → ↑ ↓</b> girar la cámara 15° (Shift: 45°)</div>
            </div>
          ) : (
            <button className="help-open btn" onClick={() => setShowHelp(true)} title="Ver controles">?</button>
          )}
        </div>

        <aside className="panel">
          <section>
            <h3>Herramientas</h3>
            <div className="tool-grid">
              {TOOLS.map((t) => (
                <button key={t.id} className={`btn tool ${tool === t.id ? "active" : ""}`} onClick={() => setTool(t.id)} title={`${t.hint} (${t.key})`}>
                  {t.label}<kbd>{t.key}</kbd>
                </button>
              ))}
            </div>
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
            <label className="check" title="Al arrastrar muñecas y tobillos se mueve el brazo/pierna entero">
              <input type="checkbox" checked={ik} onChange={(e) => setIk(e.target.checked)} /> IK en muñecas y tobillos
            </label>
            <label className="check"><input type="checkbox" checked={showJoints} onChange={(e) => setShowJoints(e.target.checked)} /> Articulaciones (J)</label>
            <label className="check"><input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} /> Rejilla (G)</label>
          </section>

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

          <section>
            <h3>Pose</h3>
            <div className="subhead">Dirección del maniquí</div>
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
            <Slider label="Giro" value={toDeg(pose.yaw)} min={-180} max={180} step={1} unit="°" def={0}
              onChange={(v) => setPose((p) => ({ ...p, yaw: (v * Math.PI) / 180 }))} onStart={commit} />
            <Slider label="Inclinación" value={toDeg(pose.pitch)} min={-180} max={180} step={1} unit="°" def={0}
              onChange={(v) => setPose((p) => ({ ...p, pitch: (v * Math.PI) / 180 }))} onStart={commit} />
            <Slider label="Rotación" value={toDeg(pose.rotation)} min={-180} max={180} step={1} unit="°" def={0}
              onChange={(v) => setPose((p) => ({ ...p, rotation: (v * Math.PI) / 180 }))} onStart={commit} />
            <div className="subhead">{selHandle ? selHandle.handle ?? selHandle.label : "Articulación"}</div>
            {selDef ? (
              <>
                <Slider label="Lateral" value={toDeg(pose.angles[selDef.id])} min={-180} max={180} step={1} unit="°"
                  onChange={(v) => setPose((p) => ({ ...p, angles: { ...p.angles, [selDef.id]: (v * Math.PI) / 180 } }))} onStart={commit} />
                <Slider label="Adelante/atrás" value={toDeg(pose.swing[selDef.id])} min={-180} max={180} step={1} unit="°"
                  onChange={(v) => setPose((p) => ({ ...p, swing: { ...p.swing, [selDef.id]: (v * Math.PI) / 180 } }))} onStart={commit} />
                <Slider label="Torsión" value={toDeg(pose.twist[selDef.id])} min={-180} max={180} step={1} unit="°" def={0}
                  onChange={(v) => setPose((p) => ({ ...p, twist: { ...p.twist, [selDef.id]: (v * Math.PI) / 180 } }))} onStart={commit} />
              </>
            ) : (
              <p className="muted">Pulsa una articulación para seleccionarla. Rombos de caderas y hombros: arriba/abajo mueve la pierna o el brazo hacia delante/atrás. Anillo azul de la pelvis: gira (horizontal), inclina (vertical) o ladea (Shift) la cadera.</p>
            )}
          </section>

          <section>
            <h3>Cámara</h3>
            <p className="muted">Gira toda la escena alrededor del centro del marco. La luz se queda fija en el mundo: al girar la cámara ves el lado iluminado desde otro ángulo; al girar el maniquí, cambia qué lado suyo recibe la luz.</p>
            <Slider label="Giro" value={toDeg(camera.yaw)} min={-180} max={180} step={1} unit="°" def={0}
              onChange={(v) => setCamera((c) => ({ ...c, yaw: (v * Math.PI) / 180 }))} />
            <Slider label="Inclinación" value={toDeg(camera.pitch)} min={-180} max={180} step={1} unit="°" def={0}
              onChange={(v) => setCamera((c) => ({ ...c, pitch: (v * Math.PI) / 180 }))} />
            <Slider label="Rotación" value={toDeg(camera.rotation)} min={-180} max={180} step={1} unit="°" def={0}
              onChange={(v) => setCamera((c) => ({ ...c, rotation: (v * Math.PI) / 180 }))} />
            <button className="btn wide" onClick={() => animateTo("camera", 0, 0, 0)}>Cámara de frente</button>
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
