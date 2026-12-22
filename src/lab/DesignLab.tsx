import { useState } from "react";
import "./design-lab.css";

/**
 * DESIGN-REVIEW-1: the current screen next to its candidate, both real and playable, in isolated same-origin frames
 * (src/design/frame.ts: own storage, no server). Choosing here changes nothing for players.
 */
type View = { id: string; name: string; design: string; query?: string; hash: string };
const VIEWS: View[] = [
  { id: "home", name: "홈", design: "home", hash: "home" },
  { id: "table", name: "게임 화면", design: "table", hash: "play" },
  { id: "result", name: "결과 · 1:1", design: "result", query: "scene=comeback", hash: "home" },
  { id: "result-multi", name: "결과 · 여러 명", design: "result", query: "scene=field", hash: "home" },
  { id: "room", name: "대기실", design: "room", query: "scene=room", hash: "home" },
  { id: "review", name: "복기", design: "review", query: "scene=review", hash: "home" },
  { id: "shop", name: "상점", design: "shop", hash: "shop" },
  { id: "inventory", name: "인벤토리", design: "shop", hash: "inventory" },
  { id: "records", name: "기록", design: "pages", hash: "records" },
  { id: "profile", name: "프로필", design: "pages", hash: "profile" },
];
const SIZES = [
  { id: "phone", name: "세로 휴대폰", w: 390, h: 844 },
  { id: "land", name: "가로 휴대폰", w: 844, h: 390 },
  { id: "pc", name: "데스크톱", w: 1366, h: 768 },
] as const;

/** Address of one side. The server address is a closed local port: the frame answers every request itself. */
export const designUrl = (v: View, side: "current" | "candidate") =>
  `${location.pathname}?design=${side === "current" ? "current" : v.design}&online-server=${encodeURIComponent("http://127.0.0.1:9")}${v.query ? "&" + v.query : ""}#${v.hash}`;

export default function DesignLab() {
  const [view, setView] = useState(VIEWS[0]);
  const [size, setSize] = useState<(typeof SIZES)[number]>(SIZES[0]);
  const [run, setRun] = useState(0);
  const [open, setOpen] = useState(false);
  return (
    <section aria-label="디자인 비교" className="design-lab">
      <h2>디자인 비교 <small>(현재 · 새 후보, 운영 화면에는 반영되지 않음)</small></h2>
      <div className="row chips" role="group" aria-label="비교할 화면">
        {VIEWS.map((v) => <button key={v.id} type="button" aria-pressed={view === v} onClick={() => { setView(v); setOpen(true); }}>{v.name}</button>)}
      </div>
      <div className="row chips" role="group" aria-label="화면 크기">
        {SIZES.map((s) => <button key={s.id} type="button" aria-pressed={size === s} onClick={() => setSize(s)}>{s.name}</button>)}
        {open && <button type="button" onClick={() => setRun((n) => n + 1)}>다시 불러오기</button>}
      </div>
      {!open ? <button type="button" className="primary" onClick={() => setOpen(true)}>비교 화면 열기</button> : (
        <div className="design-pair" data-size={size.id}>
          {(["current", "candidate"] as const).map((side) => (
            <figure key={side}>
              <figcaption>{side === "current" ? "현재" : "새 후보"}</figcaption>
              <div className="design-frame" style={{ "--w": size.w, "--h": size.h } as React.CSSProperties}>
                <iframe key={`${view.id}-${run}`} title={`${view.name} ${side === "current" ? "현재" : "새 후보"}`} src={designUrl(view, side)} width={size.w} height={size.h} />
              </div>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}
