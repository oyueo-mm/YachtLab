/**
 * QUICK-BAR-UX-2: how a preset line is drawn in a quick-bar cell. Pure functions (the browser only supplies the cell's inner
 * width). The SENT text is never touched: this is the display form only, the full text stays in the button's accessible name and
 * tooltip, and the "더보기" popup (wider cells) shows more of it.
 *
 * Rules (the owner's list): a short line stays on ONE line; a line that does not fit breaks only at spaces (never inside a word, so
 * a "!" can never sit alone on a line); a trailing "!" / "." is dropped from the display only when that is what makes it fit (a "?" stays, it carries
 * the tone); every line of a bar uses the same font size (the smallest one any of them needs), so the row reads as one piece; a line
 * that does not fit even in two lines at the smallest size is shortened with an explicit "…" (marked, so it is never mistaken
 * for the whole text).
 */
export const LABEL_FONT_MAX = 13;
export const LABEL_FONT_MIN = 11;
/** Narrow cells (six cells on a 375px phone: inner ≈ 42px) may go below 11px so six slots stay readable: 11px from 58px, 10px from 50px, else 9.5px. */
export const LABEL_FONT_FLOOR = 9.5;
/** A line drawn as written must reach this size; below it, its hand-written short form is used when that is clearly bigger. */
export const READABLE_FONT = 10.5;
export const minFontFor = (inner: number) => (inner >= 58 ? LABEL_FONT_MIN : inner >= 50 ? 10 : LABEL_FONT_FLOOR);
export const LABEL_FONT_STEP = 0.5;
/** A cell holds at most this many lines of text (the bar's 40–44px cells hold two lines of ≤ 13px at 1.15 line height). */
export const LABEL_MAX_LINES = 2;

export type QuickLabel = {
  /** Lines to draw (each one is drawn with `white-space: nowrap`). */
  lines: string[];
  /** The drawn text is an abbreviation (a hand-written short form, or cut with "…"); the full text is in the accessible name and tooltip. */
  shortened: boolean;
  /** Cut off with "…" (no short form fitted either). */
  truncated?: boolean;
};

/** The line as written, spaces normalised. */
const plain = (text: string) => text.trim().replace(/\s+/gu, " ");

/** Shorter display form: no trailing "!" or "." ("…" goes too from five characters up; kept in "아…", "고민되네…"). */
export function stripTail(text: string): string {
  const full = plain(text);
  let s = full.replace(/[!.]+$/u, "");
  if (/…$/u.test(s)) {
    const bare = s.replace(/…+$/u, "");
    if ([...bare].length >= 5) s = bare;
  }
  return [...s].length >= 2 ? s : full;
}

/** Width of one character in em (conservative: measured with the app's fallback fonts, Pretendard / Noto Sans KR / Inter are close):
 *  Hangul 1, "…" 1, "?" 0.6, other punctuation 0.4, a space 0.3, digits 0.68, capital Latin 0.75, lower Latin 0.6. */
export function emWidth(s: string): number {
  let w = 0;
  for (const ch of s) {
    if (/\s/u.test(ch)) w += 0.3;
    else if (ch === "…") w += 1;
    else if (ch === "?") w += 0.6;
    else if (/[A-Z]/u.test(ch)) w += 0.75;
    else if (/[0-9]/u.test(ch)) w += 0.68;
    else if (/[a-z]/u.test(ch)) w += 0.6;
    else if (/[.,!·'"\-:;]/u.test(ch)) w += 0.4;
    else if (ch === "~") w += 0.7;
    else w += 1;
  }
  return w;
}

/** Safety margin on the cell's inner width (font rendering differs between phones). */
const MARGIN = 0.97;

/** Best split of the words into at most `lines` lines (the smallest widest line); null when there is nothing to split. */
function balance(words: string[], lines: number): string[] | null {
  if (words.length < 2 || lines < 2) return null;
  let best: string[] | null = null;
  let bestW = Infinity;
  for (let cut = 1; cut < words.length; cut++) {
    const a = words.slice(0, cut).join(" ");
    const b = words.slice(cut).join(" ");
    const w = Math.max(emWidth(a), emWidth(b));
    if (w < bestW) { bestW = w; best = [a, b]; }
  }
  return best;
}

export type Fit = { lines: string[]; font: number } | null;

function fitOne(shown: string, inner: number): Fit {
  const words = shown.split(" ");
  const oneW = emWidth(shown);
  const two = balance(words, LABEL_MAX_LINES);
  const twoW = two ? Math.max(...two.map(emWidth)) : Infinity;
  const lo = minFontFor(inner);
  for (let f = LABEL_FONT_MAX; f >= lo - 1e-6; f -= LABEL_FONT_STEP) if (oneW * f <= inner * MARGIN) return { lines: [shown], font: f };
  for (let f = LABEL_FONT_MAX; f >= lo - 1e-6; f -= LABEL_FONT_STEP) if (two && twoW * f <= inner * MARGIN) return { lines: two, font: f };
  return null;
}

/**
 * The best layout of `text` for a cell `inner` px wide: the line as written when it fits (one line, else two lines at the
 * biggest font in range), otherwise without its trailing "!" / "."; null when no font fits either way.
 */
export function fitLabel(text: string, inner: number): Fit {
  const asWritten = plain(text);
  const first = fitOne(asWritten, inner);
  const stripped = stripTail(text);
  if (stripped === asWritten) return first;
  const second = fitOne(stripped, inner);
  if (!first) return second;
  if (!second) return first;
  // one line beats two lines; otherwise the bigger font wins, ties keep the text as written
  const rank = (f: NonNullable<Fit>) => (f.lines.length === 1 ? 100 : 0) + f.font;
  return rank(second) > rank(first) ? second : first;
}

/** Last resort: fill up to two lines at the smallest font and end with "…". */
export function shorten(text: string, inner: number, font = minFontFor(inner)): string[] {
  const shown = stripTail(text);
  const cap = (inner * MARGIN) / font; // em per line
  const lines: string[] = [];
  let line = "";
  let cut = false;
  const words = shown.split(" ");
  for (let wi = 0; wi < words.length && !cut; wi++) {
    const w = words[wi];
    const next = line ? line + " " + w : w;
    if (emWidth(next) <= cap) { line = next; continue; }
    if (line && lines.length + 1 < LABEL_MAX_LINES) { lines.push(line); line = ""; wi--; continue; }
    // the word (or what is left of the last line) does not fit: cut it, marked with "…"
    let head = line ? line + " " + w : w;
    while (head.length > 1 && emWidth(head + "…") > cap) head = [...head].slice(0, -1).join("").trimEnd();
    line = head + "…";
    cut = true;
  }
  if (line) lines.push(line);
  return lines.slice(0, LABEL_MAX_LINES);
}

/**
 * Layout for a whole bar: one font size for every line (the smallest any of them needs). A line that does not fit, or would be
 * drawn below 10.5px, uses its hand-written short form (`shorts`, same index) when that is clearly bigger; only when no short form
 * fits either is it cut with "…".
 * `inner` is the cell's content width in px (0 = not measured yet: the plain text on one line at the middle size).
 */
export function layoutLabels(texts: readonly string[], inner: number, shorts: readonly (string | undefined)[] = []): { font: number; labels: QuickLabel[] } {
  if (!(inner > 0)) return { font: 12, labels: texts.map((x) => ({ lines: [plain(x)], shortened: false })) };
  let font = LABEL_FONT_MAX;
  const labels = texts.map((x, i): QuickLabel => {
    const f = fitLabel(x, inner);
    const sh = shorts[i];
    const g = sh ? fitLabel(sh, inner) : null;
    // as written when it reads well (≥ 10.5px) or no clearly bigger short form exists
    if (f && (f.font >= READABLE_FONT || !g || g.font < f.font + 1)) { font = Math.min(font, f.font); return { lines: f.lines, shortened: false }; }
    if (g) { font = Math.min(font, g.font); return { lines: g.lines, shortened: true }; }
    font = Math.min(font, minFontFor(inner));
    return { lines: shorten(sh ?? x, inner), shortened: true, truncated: true };
  });
  return { font, labels };
}

/** How a set of lines lays out in cells of this inner width (used by the tests and the decision record's numbers). */
export function displayLabelStats(texts: readonly string[], inner: number, shorts: readonly (string | undefined)[] = []): { oneLine: number; twoLines: number; abbreviated: number; truncated: number } {
  const out = { oneLine: 0, twoLines: 0, abbreviated: 0, truncated: 0 };
  const { labels } = layoutLabels(texts, inner, shorts);
  for (const l of labels) {
    if (l.truncated) out.truncated++;
    else if (l.shortened) out.abbreviated++;
    else if (l.lines.length === 1) out.oneLine++;
    else out.twoLines++;
  }
  return out;
}
