import { useState, type CSSProperties } from "react";
import type { ItemDef } from "../../economy/live/catalog";
import names from "./title/emblems.json";
import sheet from "./title/emblems.webp?url";
import "./next-looks.css";

/**
 * GRAPHICS-METHOD-1 (D-1714): the rendered pictures of profile items, nickname effects, titles and speech bubbles. One place draws them, so a seat, the shop, the
 * profile and the lab show the same thing. Presentation only: ids, prices, levels and what a player owns come from the catalogue as before.
 *
 * To go back to the earlier look, switch a kind off here (the earlier styles are still in the style sheets). One browser only: localStorage `yachtlab.nextlooks` = "off".
 */
const ON = { profile: true, name: true, title: true, bubble: true };
type Kind = keyof typeof ON;
const on = (kind: Kind) => {
  if (!ON[kind]) return false;
  try { return localStorage.getItem("yachtlab.nextlooks") !== "off"; } catch { return true; }
};

// "no-inline": a small picture stays a file of its own instead of growing the first bundle.
const PROFILE = import.meta.glob<string>("./profile/*.webp", { query: "?url&no-inline", import: "default", eager: true });
const CREST = import.meta.glob<string>("./crest/*.webp", { query: "?url&no-inline", import: "default", eager: true });
const NAME = import.meta.glob<string>("./name/*.webp", { query: "?url&no-inline", import: "default", eager: true });
const PLATE = import.meta.glob<string>("./title/plate-*.webp", { query: "?url&no-inline", import: "default", eager: true });
const BUBBLE = import.meta.glob<string>("./bubble/*.webp", { query: "?url&no-inline", import: "default", eager: true });
const stems = (files: Record<string, string>) => Object.keys(files).map((f) => f.slice(f.lastIndexOf("/") + 1, -5));

/** Profile items that have a medal; from Lv.2 a wreath of the medal's own material stands behind it. */
export const MEDALS = stems(PROFILE);
export function medalOf(item: ItemDef | null | undefined, level = 1) {
  const id = item?.category === "profile" ? item.id.slice("profile.".length) : "";
  const src = PROFILE[`./profile/${id}.webp`];
  return src && on("profile") ? { src, crest: CREST[`./crest/${id}-${level}.webp`] } : null;
}
/** Fills the `.player-icon.next` around it. A picture that does not load gives way to `children` (the emoji). */
export function Medal({ medal, children }: { medal: { src: string; crest?: string }; children?: React.ReactNode }) {
  const [failed, setFailed] = useState("");
  if (failed === medal.src) return <>{children}</>;
  return (
    <>
      {medal.crest && <img className="medal-crest" src={medal.crest} alt="" draggable={false} />}
      <span className="medal"><img src={medal.src} alt="" draggable={false} onError={() => setFailed(medal.src)} />{medal.crest && <i />}</span>
    </>
  );
}

export const NAME_LOOKS = stems(NAME).filter((n) => !n.startsWith("_"));
/** A nickname with its effect (`css` is the catalogue's `namefx-*`): letters cut out of a lit strip on a dark contour, readable on light and dark. */
export function NameLook({ name, css = "", level = 1 }: { name: string; css?: string | null; level?: number }) {
  const id = /\bnamefx-(\w+)/.exec(css ?? "")?.[1] ?? "", file = NAME[`./name/${id}.webp`];
  if (!file || !on("name")) return <span className={"player-name" + (css ? ` ${css} fx-lv${level}` : "")} data-text={name}>{name}</span>;
  const style = { "--nn": `url(${file})`, "--te": `url(${sheet})`, "--wave": `url(${NAME["./name/_wave.webp"]})`, "--flame": `url(${NAME["./name/_flame.webp"]})` } as CSSProperties;
  return (
    <span className="player-name next">
      <span className={`namenext namenext-${id} nn-lv${level}`} data-text={name} style={style}><b data-text={name}>{name}</b>{(level > 1 || id === "neon" || id === "glow") && <i aria-hidden="true" />}</span>
    </span>
  );
}

/** Titles of hidden achievements stand on a night-sky plate; the other ones that only an achievement gives on bronze; the rest on the plate of their tier. */
const HIDDEN = new Set(["lucky_star", "300", "310", "perfect", "ach.storm", "ach.upper80", "ach.straight", "ach.flawless", "ach.underdog", "ach.mythic"].map((n) => "title." + n));
const plateOf = (it: ItemDef) => (it.id === "title.christmas" ? "frost" : it.tier === "special" ? (HIDDEN.has(it.id) ? "hidden" : "special") : it.tier === "basic" ? "common" : it.tier);
export function TitleLook({ item, className = "" }: { item: ItemDef; className?: string }) {
  const n = names.indexOf(item.id.slice("title.".length)), plate = plateOf(item), file = PLATE[`./title/plate-${plate}.webp`];
  const extra = className ? " " + className : "";
  if (n < 0 || !file || !on("title")) return <span className={"player-title" + (item.look.css ? " " + item.look.css : "") + extra} data-title={item.id}>{item.look.text}</span>;
  return (
    <span className={"player-title next" + extra}>
      <span className={`titlenext titlenext-${plate}`} style={{ "--tp": `url(${file})`, "--te": `url(${sheet})`, "--tx": n % 7, "--ty": Math.floor(n / 7) } as CSSProperties}><i aria-hidden="true" />{item.look.text}</span>
    </span>
  );
}

const TILED = new Set(["holo", "check", "dots", "christmas", "cloud"]);
/** Speech bubble frame for the catalogue's `bubble-*` classes: the corners keep their size, only the plain band between them follows the text. */
export function bubbleOf(css: string): { className: string; style?: CSSProperties } {
  const id = /\bbubble-(?!lv\d)(\w+)/.exec(css)?.[1] ?? "", level = +(/\bbubble-lv(\d)/.exec(css)?.[1] ?? 1);
  const file = BUBBLE[`./bubble/${id}-${level}.webp`] ?? BUBBLE[`./bubble/${id}.webp`];
  if (!file || !on("bubble")) return { className: css };
  return { className: `bubnext bubnext-${id} bubnext-lv${level}`, style: { "--bub": `url(${file})`, "--bub-fit": TILED.has(id) ? "round" : "stretch" } as CSSProperties };
}
