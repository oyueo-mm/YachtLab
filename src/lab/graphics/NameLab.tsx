import { useState } from "react";
import { ITEMS, itemById } from "../../economy/live/catalog";
import { NAME_LOOKS, NameLook, TitleLook } from "../../play/next-looks";

const TITLES = ITEMS.filter((i) => i.category === "title" && i.id !== "title.none" && !i.retired);
const idOf = (n: string) => "nameFx." + (n === "holo" ? "hologram" : n);

/** Every nickname effect and title the game draws, on the dark seat, on light, and large. */
export default function NameLab() {
  const [lv, setLv] = useState(3), [name, setName] = useState("바람의요트");
  return (
    <>
      <div className="row chips" role="group" aria-label="강화 단계">{[1, 2, 3].map((n) => <button key={n} type="button" aria-pressed={lv === n} data-nlevel={n} onClick={() => setLv(n)}>Lv.{n}</button>)}<input aria-label="닉네임" value={name} maxLength={12} onChange={(e) => setName(e.target.value)} /></div>
      <div className="gfxm-names" data-testid="gfxm-names">
        {NAME_LOOKS.map((id) => {
          const it = itemById(idOf(id))!, level = Math.min(lv, it.maxLevel), el = <NameLook name={name || "이름"} css={it.look.css} level={level} />;
          return <figure key={id}><figcaption>{it.name}{it.maxLevel > 1 ? <small> Lv.{level}</small> : null}</figcaption><div><span className="gfxm-n-dark">{el}</span><span className="gfxm-n-light">{el}</span><span className="gfxm-n-light gfxm-n-big">{el}</span></div></figure>;
        })}
      </div>
      <h3>칭호</h3>
      <div className="gfxm-titles" data-testid="gfxm-titles">
        {TITLES.map((it) => <figure key={it.id}><span className="gfxm-n-dark"><TitleLook item={it} /></span><span className="gfxm-n-light"><TitleLook item={it} /></span></figure>)}
      </div>
    </>
  );
}
