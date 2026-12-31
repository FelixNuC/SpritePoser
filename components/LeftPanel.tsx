"use client";

import { useEffect, useRef } from "react";
import { POSE_PRESETS, type PoseCategory, type PosePresetId, type Vec3 } from "@/lib/mannequin/model";
import {
  DEFAULT_LIGHT, MATERIALS, MATERIAL_PARTS, defaultEmission,
  type Emission, type MaterialId, type Materials, type Palette, type StyleId,
} from "@/lib/mannequin/render";
import { ITEMS, ITEM_BY_ID, SLOTS, equippedInstrument, equippedTool, equippedWeapon, toggleItem, type ItemId, type Outfit } from "@/lib/mannequin/equipment";
import { isCloth } from "@/lib/mannequin/cloth";
import { HAND_POSES, type HandPoseId } from "@/lib/mannequin/hand";

// Los grupos de un arma solo aparecen cuando esa arma está equipada.
const POSE_GROUPS: { id: PoseCategory; label: string; weapon?: ItemId | "herramienta" | "instrumento" }[] = [
  { id: "basicas", label: "Básicas" },
  { id: "lucha", label: "Lucha" },
  { id: "pistola", label: "Pistola", weapon: "pistola" },
  { id: "rifle", label: "Rifle", weapon: "rifle" },
  { id: "katana", label: "Katana", weapon: "katana" },
  { id: "bate", label: "Bate", weapon: "bate" },
  { id: "mandoble", label: "Mandoble", weapon: "mandoble" },
  { id: "sable", label: "Espada láser", weapon: "sable" },
  { id: "herramienta", label: "Herramienta", weapon: "herramienta" }, // cualquier herramienta
  { id: "instrumento", label: "Tocar", weapon: "instrumento" }, // las poses del instrumento que lleve
];

type Props = {
  kind: "humano" | "mano" | "criatura" | "objeto";
  onHandPose: (id: HandPoseId) => void;
  /** Poses de la criatura actual. */
  creaturePoses?: { id: string; label: string }[];
  onCreaturePose: (id: string) => void;
  /** El objeto actual emite luz (líquido luminoso, llama, rayo…). */
  propGlows: boolean;
  onPose: (id: PosePresetId) => void;
  light: Vec3;
  onLight: (l: Vec3) => void;
  materials: Materials;
  onMaterials: (m: Materials) => void;
  emission: Emission;
  onEmission: (e: Emission) => void;
  palette: Palette;
  style: StyleId;
  onStyleShaded: () => void;
  outfit: Outfit;
  onOutfit: (o: Outfit) => void;
  clothFixed: boolean;
  onResetCloth: () => void;
  physics: boolean;
};

export default function LeftPanel({
  kind, onHandPose, creaturePoses, onCreaturePose, propGlows, onPose, light, onLight, materials, onMaterials, emission, onEmission, palette, style, onStyleShaded, outfit, onOutfit, clothFixed, onResetCloth, physics,
}: Props) {
  const weapon = equippedWeapon(outfit);
  const tool = equippedTool(outfit);
  const inst = equippedInstrument(outfit);
  const held = (w?: ItemId | "herramienta" | "instrumento") => !w || w === weapon || (w === "herramienta" && !!tool) || (w === "instrumento" && !!inst);
  const shaded = style === "sombreado";
  const allSame = MATERIAL_PARTS.every((p) => materials[p.id] === materials.head) ? materials.head : null;
  const bodyGlows = MATERIAL_PARTS.some((p) => materials[p.id] === "luz");
  const human = kind === "humano";
  const hasLight = (bodyGlows && kind !== "objeto") || (human && weapon === "sable") || propGlows;

  return (
    <aside className="panel left">
      {kind === "criatura" && creaturePoses && (
        <section>
          <h3>Poses</h3>
          <div className="pose-grid">
            {creaturePoses.map((p) => <button key={p.id} className="btn" onClick={() => onCreaturePose(p.id)}>{p.label}</button>)}
          </div>
        </section>
      )}
      {kind === "mano" && (
        <section>
          <h3>Poses de la mano</h3>
          <div className="pose-grid">
            {HAND_POSES.map((p) => <button key={p.id} className="btn" onClick={() => onHandPose(p.id)}>{p.label}</button>)}
          </div>
        </section>
      )}
      {human && (
      <section>
        <h3>Poses</h3>
        {POSE_GROUPS.filter((g) => held(g.weapon)).map((g) => (
          <details key={g.id} className="pose-group" open={g.id === "basicas" || !!g.weapon}>
            <summary>{g.label}</summary>
            <div className="pose-grid">
              {POSE_PRESETS.filter((p) => (p.cat ?? "basicas") === g.id && (!p.for || (!!inst && p.for.includes(inst)))).map((p) => (
                <button key={p.id} className="btn" onClick={() => onPose(p.id)}>{p.label}</button>
              ))}
            </div>
          </details>
        ))}
      </section>
      )}

      {human && (
      <section>
        <h3>Equipo</h3>
        {SLOTS.map((slot) => (
          <details key={slot.id} className="pose-group">
            <summary>
              {slot.label}
              {outfit.items.some((i) => ITEM_BY_ID[i].slot === slot.id) && <span className="dot-on" />}
            </summary>
            <div className="pose-grid">
              {ITEMS.filter((i) => i.slot === slot.id).map((i) => (
                <button key={i.id} className={`btn ${outfit.items.includes(i.id) ? "active" : ""}`}
                  onClick={() => onOutfit(toggleItem(outfit, i.id))}>{i.label}</button>
              ))}
            </div>
          </details>
        ))}
        {outfit.items.length > 0 && (
          <>
            <div className="subhead">Puesto</div>
            <div className="equip-list">
              {outfit.items.map((id) => (
                <div key={id} className="equip-row">
                  <input type="color" value={outfit.colors[id] ?? ITEM_BY_ID[id].color} disabled={outfit.usePalette}
                    title="Color" onChange={(e) => onOutfit({ ...outfit, colors: { ...outfit.colors, [id]: e.target.value } })} />
                  <span>{ITEM_BY_ID[id].label}</span>
                  <button className="link" onClick={() => onOutfit(toggleItem(outfit, id))} title="Quitar">Quitar</button>
                </div>
              ))}
            </div>
            <label className="check">
              <input type="checkbox" checked={outfit.usePalette} onChange={(e) => onOutfit({ ...outfit, usePalette: e.target.checked })} />
              Usar la paleta del maniquí
            </label>
            {outfit.items.some(isCloth) && (
              <>
                <p className="muted small">
                  {physics ? "Física activa…" : "La ropa de tela se mueve al arrastrar o girar el maniquí; al soltar, se queda así."}
                </p>
                {clothFixed && <button className="btn wide" onClick={onResetCloth}>Dejar caer la tela</button>}
              </>
            )}
            <button className="btn wide" onClick={() => onOutfit({ ...outfit, items: [] })}>Quitar todo</button>
          </>
        )}
      </section>
      )}

      <section>
        <h3>Luz</h3>
        {!shaded && <ShadedHint onClick={onStyleShaded} />}
        <div className={shaded ? "" : "dimmed"}>
          <LightPad light={light} onChange={onLight} palette={palette} />
          <div className="row">
            <button className={`btn ${light.z > 0 ? "active" : ""}`} onClick={() => onLight({ ...light, z: -light.z })}
              title="La luz viene de detrás del maniquí">Contraluz</button>
            <button className="btn" onClick={() => onLight(DEFAULT_LIGHT)}>Restablecer</button>
          </div>
        </div>
      </section>

      <section>
        <h3>Materiales</h3>
        {!shaded && <ShadedHint onClick={onStyleShaded} />}
        <div className={shaded ? "" : "dimmed"}>
          {kind === "objeto" && <p className="muted small">Cada objeto tiene sus propios materiales (cristal, cerámica, metal…). Sus colores y si brilla se eligen en Modelo.</p>}
          {kind !== "objeto" && <div className="subhead">{kind === "mano" ? "Toda la mano" : kind === "criatura" ? "Toda la criatura" : "Todo el cuerpo"}</div>}
          {kind !== "objeto" && <div className="seg wrap">
            {MATERIALS.map((m) => (
              <button key={m.id} className={`btn ${allSame === m.id ? "active" : ""}`}
                onClick={() => onMaterials(Object.fromEntries(MATERIAL_PARTS.map((p) => [p.id, m.id])) as Materials)}>
                {m.label}
              </button>
            ))}
          </div>}
          {human && <div className="subhead">Por partes</div>}
          {human && MATERIAL_PARTS.map((p) => (
            <label key={p.id} className="field">
              <span>{p.label}</span>
              <select value={materials[p.id]} onChange={(e) => onMaterials({ ...materials, [p.id]: e.target.value as MaterialId })}>
                {MATERIALS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
          ))}
          {hasLight && (
            <>
              <div className="subhead">Luz emitida</div>
              {bodyGlows && kind !== "objeto" && (
                <label className="field">
                  <span>Color ({kind === "mano" ? "mano" : "cuerpo"})</span>
                  <input type="color" value={emission.color} onChange={(e) => onEmission({ ...emission, color: e.target.value })} />
                </label>
              )}
              {human && weapon === "sable" && <p className="muted small">El color de la hoja (y de su luz) se cambia en Equipo.</p>}
              {kind === "objeto" && <p className="muted small">La luz es del color del objeto (o de su líquido).</p>}
              <Range label="Alcance" value={emission.range} min={0} max={0.6} step={0.01} onChange={(v) => onEmission({ ...emission, range: v })} />
              <Range label="Intensidad" value={emission.strength} min={0} max={1} step={0.01} onChange={(v) => onEmission({ ...emission, strength: v })} />
              <button className="btn wide" onClick={() => onEmission(defaultEmission())}>Restablecer luz</button>
            </>
          )}
        </div>
      </section>
    </aside>
  );
}

function Range({ label, value, min, max, step, onChange }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void;
}) {
  return (
    <label className="slider">
      <span className="slider-label">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="slider-value">{Math.round((value / max) * 100)}%</span>
    </label>
  );
}

function ShadedHint({ onClick }: { onClick: () => void }) {
  return (
    <p className="muted small">
      Solo se aplica con el estilo Sombreado. <button className="link" onClick={onClick}>Activarlo</button>
    </p>
  );
}

/** Almohadilla de luz: arrastra el punto para elegir de dónde viene la luz. Muestra una esfera de prueba. */
function LightPad({ light, onChange, palette }: { light: Vec3; onChange: (l: Vec3) => void; palette: Palette }) {
  const padRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const back = light.z > 0;

  // Esfera pixel art de previsualización.
  useEffect(() => {
    const N = 24;
    const ctx = canvasRef.current!.getContext("2d")!;
    const img = ctx.createImageData(N, N);
    const rgb = palette.colors.map((h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; });
    const [OUT, , SHADOW, BASE, LIGHTC] = rgb;
    const r = N / 2 - 1.5;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const vx = x + 0.5 - N / 2, vy = y + 0.5 - N / 2;
      const d2 = vx * vx + vy * vy;
      let c: number[] | null = null;
      if (d2 <= r * r) {
        const h = Math.sqrt(r * r - d2);
        const lit = (vx * light.x + vy * light.y - h * light.z) / r;
        c = lit > 0.7 ? LIGHTC : lit < 0.15 ? SHADOW : BASE;
      } else if (d2 <= (r + 1) * (r + 1)) c = OUT;
      if (c) { const p = (y * N + x) * 4; img.data[p] = c[0]; img.data[p + 1] = c[1]; img.data[p + 2] = c[2]; img.data[p + 3] = 255; }
    }
    ctx.putImageData(img, 0, 0);
  }, [light, palette]);

  const setFrom = (e: React.PointerEvent) => {
    const rect = padRef.current!.getBoundingClientRect();
    let x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    let y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    const m = Math.hypot(x, y);
    if (m > 0.98) { x = (x / m) * 0.98; y = (y / m) * 0.98; }
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    onChange({ x, y, z: back ? z : -z });
  };

  return (
    <div
      ref={padRef}
      className="lightpad"
      onPointerDown={(e) => { (e.target as Element).setPointerCapture(e.pointerId); setFrom(e); }}
      onPointerMove={(e) => { if (e.buttons) setFrom(e); }}
      title="Arrastra para mover la luz"
    >
      <canvas ref={canvasRef} width={24} height={24} />
      <span className="lightdot" style={{ left: `${(light.x + 1) * 50}%`, top: `${(light.y + 1) * 50}%` }} />
    </div>
  );
}
