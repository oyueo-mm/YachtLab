import { useState } from "react";
import { itemById } from "../../economy/live/catalog";
import { ProfileAvatar } from "../../play/Looks";
import type { PublicLook } from "../../economy/live/catalog";

const FILES = import.meta.glob<string>("./assets/profile/*.webp", { query: "?url", import: "default", eager: true });
/** Profile decorations as rendered medals (scripts/art3d/profile/medals.py) next to the emoji the game shows today. */
export const PROFILE_NEXT = ["star", "crown", "planet", "wave", "flame", "snowflake", "crystal", "golden_die", "cat", "dog", "panda", "fox", "blossom", "clover", "moon", "alien"];
const SIZES = [96, 40, 26];

export default function ProfileLab() {
  const [lv, setLv] = useState(3);
  return (
    <>
      <div className="row chips" role="group" aria-label="강화 단계">{[1, 2, 3].map((n) => <button key={n} type="button" aria-pressed={lv === n} onClick={() => setLv(n)}>Lv.{n}</button>)}</div>
      <div className="gfxm-medals" data-testid="gfxm-medals" data-lv={lv}>
        {PROFILE_NEXT.map((id) => {
          const it = itemById("profile." + id)!;
          return <figure key={id}><figcaption>{it.name}</figcaption>
            <div><small>현재</small>{SIZES.map((px) => <span key={px} className="gfxm-slot" style={{ width: px, height: px }}><ProfileAvatar me look={{ profile: it.id, profileLv: lv } as PublicLook} size={Math.round(px * 0.8)} /></span>)}</div>
            <div><small>후보</small>{SIZES.map((px) => <span key={px} className="gfxm-slot gfxm-medal" style={{ width: px, height: px }}><img src={FILES[`./assets/profile/${id}.webp`]} alt="" width={px} height={px} />{lv > 1 && px > 30 ? <i aria-hidden="true" /> : null}</span>)}</div>
          </figure>;
        })}
      </div>
    </>
  );
}
