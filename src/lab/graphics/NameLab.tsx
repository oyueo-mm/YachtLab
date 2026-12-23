import { useState, type CSSProperties, type ReactElement } from "react";
import { ITEMS, itemById, type ItemDef } from "../../economy/live/catalog";
import names from "./assets/title/emblems.json";
import sheet from "./assets/title/emblems.webp?url";

const TEX = import.meta.glob<string>("./assets/name/*.webp", { query: "?url", import: "default", eager: true });
/** Nickname effects as baked materials (scripts/art3d/name): the letters are cut out of a lit strip and stand on a dark contour, so they read on light and dark. */
export const NAME_NEXT = ["sky", "mint", "coral", "violet", "sunset", "ocean", "forest", "gold", "glow", "neon", "aurora", "ember", "holo", "rainbow"];
const PLATE = import.meta.glob<string>("./assets/title/plate-*.webp", { query: "?url", import: "default", eager: true });
const TITLES = ITEMS.filter((i) => i.category === "title" && i.id !== "title.none" && !i.retired);
/** Titles of hidden achievements. */
const HIDDEN = new Set(["lucky_star", "300", "310", "perfect", "ach.storm", "ach.upper80", "ach.straight", "ach.flawless", "ach.underdog", "ach.mythic"].map((n) => "title." + n));
/** Tier plate; titles that only an achievement gives have their own bronze one, and hidden ones a night-sky plate in gold. */
const plateOf = (it: ItemDef) => it.id === "title.christmas" ? "frost" : it.tier === "special" ? (HIDDEN.has(it.id) ? "hidden" : "special") : it.tier === "basic" ? "common" : it.tier;

export function TitleNext({ it }: { it: ItemDef }) {
  const n = names.indexOf(it.id.slice(6)), p = plateOf(it);
  return <span className={`titlenext titlenext-${p}`} style={{ "--tp": `url(${PLATE[`./assets/title/plate-${p}.webp`]})`, "--te": `url(${sheet})`, "--tx": n % 7, "--ty": Math.floor(n / 7) } as CSSProperties}><i aria-hidden="true" />{it.look.text}</span>;
}

function TitleCompare() {
  return (
    <div className="gfxm-titles" data-testid="gfxm-titles">
      {TITLES.map((it) => { const now = <span className={"player-title " + (it.look.css ?? "")} data-title={it.id}>{it.look.text}</span>; return <figure key={it.id}><span className="gfxm-n-dark">{now}</span><span className="gfxm-n-light">{now}</span><span className="gfxm-n-dark"><TitleNext it={it} /></span><span className="gfxm-n-light"><TitleNext it={it} /></span></figure>; })}
    </div>
  );
}

const idOf = (n: string) => "nameFx." + (n === "holo" ? "hologram" : n);

export function NameNext({ id, lv, name }: { id: string; lv: number; name: string }) {
  return <span className={`namenext namenext-${id} nn-lv${lv}`} data-text={name} style={{ "--nn": `url(${TEX[`./assets/name/${id}.webp`]})`, "--te": `url(${sheet})`, "--wave": `url(${TEX["./assets/name/_wave.webp"]})`, "--flame": `url(${TEX["./assets/name/_flame.webp"]})` } as CSSProperties}><b data-text={name}>{name}</b>{lv > 1 || id === "neon" || id === "glow" ? <i aria-hidden="true" /> : null}</span>;
}

export default function NameLab() {
  const [lv, setLv] = useState(3), [name, setName] = useState("바람의요트");
  return (
    <>
      <div className="row chips" role="group" aria-label="강화 단계">{[1, 2, 3].map((n) => <button key={n} type="button" aria-pressed={lv === n} data-nlevel={n} onClick={() => setLv(n)}>Lv.{n}</button>)}<input aria-label="닉네임" value={name} maxLength={12} onChange={(e) => setName(e.target.value)} /></div>
      <div className="gfxm-names" data-testid="gfxm-names">
        {NAME_NEXT.map((id) => {
          const it = itemById(idOf(id))!, level = Math.min(lv, it.maxLevel), text = name || "이름";
          const row = (el: ReactElement) => <><span className="gfxm-n-dark">{el}</span><span className="gfxm-n-light">{el}</span><span className="gfxm-n-light gfxm-n-big">{el}</span></>;
          return <figure key={id}><figcaption>{it.name}{it.maxLevel > 1 ? <small> Lv.{level}</small> : null}</figcaption>
            <div><small>현재</small>{row(<span className={`player-name ${it.look.css} fx-lv${level}`} data-text={text}>{text}</span>)}</div>
            <div><small>후보</small>{row(<NameNext id={id} lv={level} name={text} />)}</div>
          </figure>;
        })}
      </div>
      <h3>칭호 <small>왼쪽 둘 현재, 오른쪽 둘 후보</small></h3><TitleCompare />
    </>
  );
}
