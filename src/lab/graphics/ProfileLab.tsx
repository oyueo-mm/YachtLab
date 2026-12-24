import { useState } from "react";
import { itemById } from "../../economy/live/catalog";
import { ProfileAvatar } from "../../play/Looks";
import type { PublicLook } from "../../economy/live/catalog";

const FILES = import.meta.glob<string>("./assets/profile/*.webp", { query: "?url", import: "default", eager: true });
/** Lv.2 and Lv.3 add a wreath of the medal's own material behind it (scripts/art3d/profile/crests.py), so a level reads in a still picture at seat size. */
const CRESTS = import.meta.glob<string>("./assets/crest/*.webp", { query: "?url", import: "default", eager: true });
/** Profile decorations as rendered medals (scripts/art3d/profile/medals.py) next to the emoji the game shows today. */
export const PROFILE_NEXT = ["star", "crown", "planet", "wave", "flame", "snowflake", "crystal", "golden_die", "cat", "dog", "panda", "fox", "blossom", "clover", "moon", "alien", "penguin", "tiger", "dragon", "unicorn", "tophat", "puzzle", "gamepad", "whale", "santa_penguin", "rudolph", "snowman"];
const SIZES = [96, 40, 26];

export default function ProfileLab() {
  const [lv, setLv] = useState(3);
  return (
    <>
      <div className="row chips" role="group" aria-label="강화 단계">{[1, 2, 3].map((n) => <button key={n} type="button" aria-pressed={lv === n} onClick={() => setLv(n)}>Lv.{n}</button>)}</div>
      <div className="gfxm-medals" data-testid="gfxm-medals" data-lv={lv}>
        {PROFILE_NEXT.map((id) => {
          const it = itemById("profile." + id)!, own = Math.min(lv, it.maxLevel ?? 1); const crest = CRESTS[`./assets/crest/${id}-${own}.webp`];
          return <figure key={id}><figcaption>{it.name}{own > 1 ? ` Lv.${own}` : ""}</figcaption>
            <div><small>현재</small>{SIZES.map((px) => <span key={px} className="gfxm-slot" style={{ width: px, height: px }}><ProfileAvatar me look={{ profile: it.id, profileLv: own } as PublicLook} size={Math.round(px * 0.8)} /></span>)}</div>
            <div><small>후보</small>{SIZES.map((px) => <span key={px} className="gfxm-slot" data-crest={crest ? own : undefined} style={{ width: px, height: px }}>{crest ? <img className="gfxm-crest" src={crest} alt="" /> : null}<span className="gfxm-medal"><img src={FILES[`./assets/profile/${id}.webp`]} alt="" />{crest && px > 30 ? <i aria-hidden="true" /> : null}</span></span>)}</div>
          </figure>;
        })}
      </div>
    </>
  );
}
