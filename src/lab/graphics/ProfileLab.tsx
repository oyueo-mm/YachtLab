import { useState } from "react";
import { itemById, type PublicLook } from "../../economy/live/catalog";
import { ProfileAvatar } from "../../play/Looks";
import { MEDALS } from "../../play/next-looks";

const SIZES = [96, 40, 26];

/** Every medal the game draws, at the size of the profile, the seat and the chat. */
export default function ProfileLab() {
  const [lv, setLv] = useState(3);
  return (
    <>
      <div className="row chips" role="group" aria-label="강화 단계">{[1, 2, 3].map((n) => <button key={n} type="button" aria-pressed={lv === n} onClick={() => setLv(n)}>Lv.{n}</button>)}</div>
      <div className="gfxm-medals" data-testid="gfxm-medals">
        {MEDALS.map((id) => {
          const it = itemById("profile." + id)!, own = Math.min(lv, it.maxLevel ?? 1);
          return <figure key={id}><figcaption>{it.name}{own > 1 ? ` Lv.${own}` : ""}</figcaption><div>{SIZES.map((px) => <ProfileAvatar key={px} me look={{ profile: it.id, profileLv: own } as PublicLook} size={px} />)}</div></figure>;
        })}
      </div>
    </>
  );
}
