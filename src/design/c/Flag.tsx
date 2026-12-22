/** International signal flags, drawn as plain fields. Each one is used for what it says at sea. */
export type FlagId = "yankee" | "kilo" | "alfa" | "sierra" | "lima";
const Y = "#ffc62b", R = "#d7262e", B = "#1c5bb8", W = "#fff", N = "#0c2340";

const ART: Record<FlagId, React.ReactNode> = {
  /* Y: "I am dragging my anchor" / the letter of Yacht: yellow and red diagonals */
  yankee: <><rect width="60" height="60" fill={Y} />{[-48, -24, 0, 24, 48].map((x) => <path key={x} d={`M${x} 60 L${x + 60} 0 h12 L${x + 12} 60z`} fill={R} />)}</>,
  /* K: "I wish to communicate with you" */
  kilo: <><rect width="30" height="60" fill={Y} /><rect x="30" width="30" height="60" fill={B} /></>,
  /* A: swallow-tailed white and blue */
  alfa: <><rect width="60" height="60" fill={N} /><path d="M0 0h28v60H0z" fill={W} /><path d="M28 0h32L46 30l14 30H28z" fill={B} /></>,
  /* S: a blue square alone on white */
  sierra: <><rect width="60" height="60" fill={W} /><rect x="19" y="19" width="22" height="22" fill={B} /></>,
  /* L: "stop": four quarters taking turns */
  lima: <><rect width="60" height="60" fill={Y} /><path d="M30 0h30v30H30zM0 30h30v30H0z" fill={N} /></>,
};

export function Flag({ id, className }: { id: FlagId; className?: string }) {
  return <svg className={className} viewBox="0 0 60 60" preserveAspectRatio={id === "sierra" ? "xMidYMid meet" : "none"} aria-hidden="true">{ART[id]}</svg>;
}
