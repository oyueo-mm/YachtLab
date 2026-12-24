import { useEffect, useRef, useState } from "react";
import type { DiceTable } from "../../dice3d/table";
import type { NextGfx } from "../../play/nextgfx/core";
import { simulateThrow } from "../../dice3d/physics";
import CourtProbe, { type ProbeStage } from "./CourtProbe";
import { trayDie } from "./tray";

/**
 * SPACE-3D-1: the heaven and hell boards the OWNER chose on 12-24, beside the boards in use, on the game's own board engine, with the real dice table over them and at the
 * sizes the tray has in the game. The third heaven candidate (the temple), which was not chosen, stays for comparison. Admin lab only; nothing is sent.
 */
type Preset = "phone" | "small" | "pc" | "wide";
/** The nature boards (NATURE-WORLD-1) come on this stage only while the measurement runs; NextGfxLab is where they are looked at. */
export type Theme = "hell" | "heaven" | "deep_sea" | "aurora" | "flower_field";
/** How a nature board is drawn while it is measured: every frame anew, or one picture that is bent. */
export type Draw = "" | "full" | "light";
export type Side = "candidate" | "temple" | "live";
type Aff = 0 | 1 | 2;
/** Which low-spec step draws the chosen boards; -1 leaves it to the device. */
type Hold = -1 | 0 | 1 | 2 | 3;
const SIDES: Record<"hell" | "heaven", [Side, string][]> = {
  hell: [["candidate", "새 보드: 용암 위 성채"], ["live", "현재 보드"]],
  heaven: [["candidate", "새 보드: 누운 문"], ["live", "현재 보드"], ["temple", "지난 후보: 하늘 신전"]],
};
/** Tray sizes measured in the game: 390 and 360 px phones, a small and a large computer window. */
const PRESETS: Record<Preset, { w: number; h: number; name: string }> = { phone: { w: 356, h: 248, name: "휴대전화" }, small: { w: 326, h: 187, name: "작은 휴대전화" }, pc: { w: 830, h: 272, name: "PC" }, wide: { w: 1170, h: 426, name: "PC 큰 창" } };
const HOLDS: [Hold, string][] = [[-1, "자동"], [0, "최고"], [1, "중간"], [2, "낮음"], [3, "정지 배경"]];
const DICE = [0, 1, 2, 3, 4];
const REST: [number, number][] = [[0.2, 0.28], [0.43, 0.58], [0.6, 0.27], [0.82, 0.5], [0.16, 0.64]];
const TIER = ["high", "mid", "low"] as const, OLD_DENSITY = [1.25, 1, 0.8];
const affOf = (a: Aff) => import("../../play/board-affinity").then((m) => m.affinity.set(a));

type StageProps = { preset: Preset; theme: Theme; side: Side; level: 1 | 2 | 3; throws: number; hold: Hold; draw?: Draw; testId: string; onInfo?: (text: string) => void; onReady?: (s: ProbeStage | null) => void };

/** One tray with one board under it and the dice over it. `throws` counts the presses of the roll button. */
function Stage({ preset, theme, side, level, throws, hold, draw = "", testId, onInfo, onReady }: StageProps) {
  const hostRef = useRef<HTMLDivElement>(null), info = useRef(onInfo), ready = useRef(onReady);
  info.current = onInfo; ready.current = onReady;
  const api = useRef<{ roll: () => void; setLevel: (l: 1 | 2 | 3) => void } | null>(null);
  const tier = hold <= 0 ? 0 : Math.min(2, hold);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const P = PRESETS[preset], w = Math.min(P.w, Math.max(240, host.parentElement!.clientWidth)), h = Math.round((P.h * w) / P.w), size = trayDie(w, h), W = w / size, H = h / size;
    info.current?.(""); // cleared before the board starts: a board can give up before the dice are there
    host.innerHTML = "";
    host.style.cssText = `position:relative;width:${w}px;height:${h}px;background:#000;overflow:hidden`;
    let dead = false, rolling = false, stopPlay: (() => void) | null = null, table: DiceTable | null = null, board: { setLevel: (l: 1 | 2 | 3) => void; dispose: () => void } | null = null, gfx: NextGfx | null = null;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const start = async () => {
      if (side === "temple") {
        const t = await import("./temple-stage");
        if (!dead) board = t.mountTemple(host, w, h, dpr, level, () => table);
      } else {
        const [core, scenes, lab, art, court, world, prior] = await Promise.all([import("../../play/nextgfx/core"), import("../../play/nextgfx/scenes"), import("../../play/nextgfx/scenes/lab-prototypes"), import("../../play/nextgfx/art"), import("../../play/nextgfx/scenes/courts/scene"), import("../../play/nextgfx/scenes/world3d/scene"), import("../../play/nextgfx/scenes/prior")]);
        const next = side === "candidate", id = `board.${theme}`, isCourt = theme === "heaven" || theme === "hell";
        // the nature boards are in the game now: the earlier scene is the one to compare them with
        const b = isCourt ? (next ? lab.LAB_COURT_BOARDS.find((x) => x.id === `${id}.r7`) : scenes.NEXT_BOARDS.find((x) => x.id === id)) : next ? scenes.NEXT_BOARDS.find((x) => x.id === id) : prior.PRIOR_BOARDS.find((x) => x.id === `${id}.v2`);
        if (dead || !b) return;
        if (next) { court.courtStats.force = hold; world.worldStats.force = draw; }
        const density = b.density?.(tier, dpr) ?? OLD_DENSITY[tier];
        gfx = new core.NextGfx({ tray: host, level, quality: TIER[tier], scale: density / dpr, art: art.loadArt, factory: b.factory, onLost: (why) => info.current?.(`이 기기에서는 이 보드를 그릴 수 없습니다. ${why}`) });
        board = { setLevel: (l) => gfx?.setLevel(l), dispose: () => { gfx?.dispose(); gfx = null; if (next) { court.courtStats.force = -1; world.worldStats.force = ""; } } };
      }
      const { DiceTable: Table } = await import("../../dice3d/table");
      if (dead) return;
      table = new Table(host, "3d-high", { adaptive: true, floorShadow: side !== "temple" });
      table.canvas.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%";
      table.layout(w, h, size);
      table.setPoses(new Map(REST.map(([x, z], i) => { const a = i * 1.1; return [i, { x: x * W, y: 0.5, z: z * H, quat: [0, Math.sin(a / 2), 0, Math.cos(a / 2)] as [number, number, number, number] }]; })));
      ready.current?.({ side, gfx, roll });
    };
    const roll = () => {
      if (!table || rolling) return;
      rolling = true;
      const starts: Record<number, { x: number; z: number }> = {};
      DICE.forEach((id) => { const p = table!.pose(id); if (p) starts[id] = { x: p.x, z: p.z }; });
      const res = simulateThrow({ width: W, height: H, direction: 1, seed: (Math.random() * 1e9) | 0, dice: DICE.map((id) => ({ id, value: 1 + ((Math.random() * 6) | 0), held: false, x: starts[id]?.x ?? 1, z: starts[id]?.z ?? 1 })), starts });
      stopPlay = table.play(res, { onDone: () => { rolling = false; } });
    };
    api.current = { setLevel: (l) => board?.setLevel(l), roll };
    void start().catch((e) => info.current?.(e instanceof Error ? e.message : String(e)));
    return () => { dead = true; ready.current?.(null); stopPlay?.(); table?.dispose(); board?.dispose(); host.innerHTML = ""; api.current = null; };
    // level changes are applied through the handle, not by rebuilding the space
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, theme, side, hold, draw]);

  useEffect(() => { api.current?.setLevel(level); }, [level]);
  useEffect(() => { if (throws) api.current?.roll(); }, [throws]);
  return <div ref={hostRef} data-testid={testId} data-side={side} />;
}

export default function HellSpaceLab() {
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<Preset>(() => (window.innerWidth < 700 ? "phone" : "pc"));
  const [theme, setTheme] = useState<Theme>("hell");
  const [side, setSide] = useState<Side>("candidate");
  const [level, setLevel] = useState<1 | 2 | 3>(3);
  const [hold, setHold] = useState<Hold>(-1);
  const [aff, setAff] = useState<Aff>(0);
  const [pair, setPair] = useState(false);
  const [draw, setDraw] = useState<Draw>("");
  const [throws, setThrows] = useState(0);
  const [info, setInfo] = useState("");
  const probe = useRef<ProbeStage | null>(null);
  useEffect(() => { void affOf(aff); return () => { void affOf(0); }; }, [aff]);
  const stage = { preset, theme, level, throws, hold, draw }, sides = SIDES[theme === "heaven" ? "heaven" : "hell"];
  const pick = <T extends string | number>(items: readonly (readonly [T, string])[], now: T, set: (v: T) => void, id: string) => <div className="row chips" role="group">{items.map(([v, name]) => <button key={v} type="button" data-testid={`${id}-${v}`} aria-pressed={now === v} onClick={() => set(v)}>{name}</button>)}</div>;

  return (
    <section className="space3d-lab" data-testid="space3d-lab" style={{ margin: "16px 0", padding: 12, border: "1px solid #333", borderRadius: 8 }}>
      <h3 style={{ margin: "0 0 8px" }}>천국·지옥 3D 공간</h3>
      <div className="row chips"><button type="button" data-testid="s3d-toggle" onClick={() => setOpen((v) => !v)}>{open ? "끄기" : "켜기"}</button></div>
      {open && <>
        {pick([["hell", "지옥"], ["heaven", "천국"]] as const, theme, (v) => { setTheme(v); setSide("candidate"); }, "s3d-theme")}
        {pick(sides, side, setSide, "s3d-side")}
        {pick([[1, "Lv.1"], [2, "Lv.2"], [3, "Lv.3"]] as const, level, setLevel, "s3d-lv")}
        <div className="row chips">
          <button type="button" data-testid="s3d-roll" onClick={() => setThrows((n) => n + 1)}>굴리기</button>
          {side !== "live" && <button type="button" data-testid="s3d-pair" aria-pressed={pair} onClick={() => setPair((v) => !v)}>현재 보드와 나란히</button>}
          <span data-testid="s3d-info" style={{ opacity: 0.7, alignSelf: "center" }}>{info}</span>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, minWidth: 0, margin: "8px 0" }}>
          <Stage {...stage} side={side} testId="s3d-host" onInfo={setInfo} onReady={(s) => { probe.current = s; }} />
          {pair && side !== "live" && <Stage {...stage} side="live" testId="s3d-host-live" />}
        </div>
        {pick((Object.keys(PRESETS) as Preset[]).map((p) => [p, PRESETS[p].name] as const), preset, setPreset, "s3d-size")}
        {pick([[0, "기본 주사위"], [1, "천사 주사위"], [2, "악마 주사위"]] as const, aff, setAff, "s3d-aff")}
        {side === "candidate" && pick(HOLDS, hold, setHold, "s3d-step")}
        <CourtProbe stage={probe} onStart={() => { setPair(false); setLevel(3); setHold(-1); setAff(0); }} show={(t, s, d) => { setTheme(t); setSide(s); setDraw(d); }} />
      </>}
    </section>
  );
}
