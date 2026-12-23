#!/usr/bin/env node
/**
 * 독립 시각 평가의 앞뒤를 맡는다(ART-HARNESS-1, D-1720). 그림을 보고 판정하는 일은 `art-critic` 에이전트가 한다.
 *   node scripts/gfx/critic.mjs pack --work <id> --method <방법> --candidate <r3> --view pc|phone|land --theme "한 문장" --next <그림>
 *        [--current <그림>] [--target <그림>] [--motion <연속 장면>] [--baseline <그림>] [--out DIR]
 *   node scripts/gfx/critic.mjs record <DIR> <답.json>   좌우를 되돌려 docs/art/reviews/<id>.json에 남기고 다음 할 일을 정한다
 *   node scripts/gfx/critic.mjs status [<id>]
 * 통과 조건과 한도는 harness/policy.json의 `art`가 원본이다. 평가자가 쓴 결론이 아니라 축별 판정으로 통과를 계산한다.
 */
import { randomInt } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const REVIEW_DIR = join(ROOT, "docs/art/reviews");
export const loadArt = () => JSON.parse(readFileSync(join(ROOT, "harness/policy.json"), "utf8")).art;
const ID = /^[a-z0-9][a-z0-9-]{0,60}$/;
const VIEWS = ["pc", "phone", "land"];

/** 답에서 빠졌거나 근거가 없는 곳. 비어 있어야 기록한다. */
export function answerProblems(answer, sides, art = loadArt()) {
  const out = [];
  for (const s of sides) {
    for (const a of art.axes) {
      const [grade, why] = answer?.[s]?.axes?.[a] ?? [];
      if (!art.grades.includes(grade) && !(a === "motion" && grade === "미확인")) out.push(`${s}.${a}: 판정 없음`);
      else if (!String(why ?? "").trim()) out.push(`${s}.${a}: 근거 없음`);
    }
    if (!["pass", "revise", "change-method"].includes(answer?.[s]?.verdict)) out.push(`${s}: verdict 없음`);
  }
  if (sides.length === 2 && (!["A", "B", "tie"].includes(answer?.winner) || !["clear", "slight"].includes(answer?.margin))) out.push("winner/margin 없음");
  if (!answer?.worst) out.push("worst 없음");
  return out;
}

/** 섞인 답을 후보 기준으로 되돌리고 통과 여부를 축에서 계산한다. */
export function unblind(answer, key, art = loadArt()) {
  const mine = answer[key.next];
  const grade = (a) => mine.axes[a][0];
  const none = art.axes.filter((a) => grade(a) === "부족");
  const weak = art.axes.filter((a) => grade(a) === "약함");
  let ahead = null;
  if (key.current) ahead = answer.winner === key.next ? answer.margin : answer.winner === "tie" ? "tie" : "behind";
  const pass =
    !none.length &&
    !weak.some((a) => art.mustHold.includes(a)) &&
    weak.length <= art.maxWeak &&
    (ahead === null || ahead === "clear") &&
    mine.verdict !== "change-method";
  return { pass, critic: mine.verdict, ahead, weak: [...none, ...weak], motionSeen: grade("motion") !== "미확인", worst: answer.worst, cause: answer.cause ?? null, fix: answer.fix ?? [], axes: mine.axes };
}

/** 이 방법을 더 붙잡고 있으면 안 되는 이유. 없으면 null. */
function methodSpent(rounds, method, art) {
  const all = (g) => Object.values(g.views);
  const failed = rounds.filter((g) => g.method === method && all(g).some((r) => !r.pass));
  if (!failed.length) return null;
  if (all(failed.at(-1)).some((r) => r.critic === "change-method")) return "평가자가 원인을 제작 방법으로 보았다";
  if (failed.length >= art.maxRoundsPerMethod) return `같은 방법으로 ${failed.length}회차 미달`;
  if (failed.length < 2) return null;
  const weak = (g) => new Set(all(g).flatMap((r) => r.weak));
  const before = weak(failed.at(-2));
  const stuck = [...weak(failed.at(-1))].filter((a) => before.has(a));
  return stuck.length ? `두 회차 연속 그대로인 축: ${stuck.join(", ")}` : null;
}

/** 기록 전체에서 다음 할 일을 정한다: need-view · pass · revise · change-method · stop */
export function decide(records, art = loadArt()) {
  if (!records.length) return { next: "need-view", why: "평가 기록이 없다" };
  const rounds = [];
  for (const r of records) {
    let g = rounds.find((x) => x.method === r.method && x.candidate === r.candidate);
    if (!g) rounds.push((g = { method: r.method, candidate: r.candidate, views: {} }));
    g.views[r.view] = r; // 같은 화면을 다시 평가하면 마지막 것
  }
  const last = rounds.at(-1);
  const seen = Object.values(last.views);
  const miss = seen.find((r) => !r.pass);
  if (miss) {
    const why = methodSpent(rounds, last.method, art);
    if (!why) return { next: "revise", why: miss.worst };
    const used = new Set(rounds.map((g) => g.method)).size;
    if (used < art.maxMethods) return { next: "change-method", why };
    return { next: "stop", why: `방법 ${used}개가 모두 미달(${why}). 완료로 적지 말고 가장 나은 판과 막힌 원인을 보고한다` };
  }
  const missing = art.views.filter((v) => !last.views[v]);
  if (missing.length) return { next: "need-view", why: `아직 평가하지 않은 화면: ${missing.join(", ")}` };
  return { next: "pass", why: seen.some((r) => r.motionSeen) ? "연구실에 올려도 된다" : "정지 그림만 통과. 움직이는 장면이면 연속 장면도 평가한다" };
}

export function readReviews(dir = REVIEW_DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));
}

function pack(o, art) {
  for (const k of ["work", "method", "candidate", "view", "theme", "next"]) if (!o[k]) throw new Error(`--${k}가 필요하다`);
  if (!ID.test(o.work)) throw new Error("--work는 영문 소문자·숫자·-만 쓴다");
  if (!VIEWS.includes(o.view)) throw new Error(`--view는 ${VIEWS.join(", ")}`);
  const out = resolve(o.out ?? `/tmp/art-critic/${o.work}-${Date.now()}`);
  if (existsSync(out)) throw new Error(`이미 있는 폴더: ${out}`);
  if (o.current && readFileSync(o.current).equals(readFileSync(o.next))) throw new Error("현재와 후보가 같은 파일이다");
  const next = o.current ? "AB"[randomInt(2)] : "A";
  const base = o.baseline ?? join(ROOT, `docs/art/baseline/${o.view === "phone" ? "phone" : "pc"}-${art.baseline}.webp`);
  mkdirSync(out, { recursive: true });
  const put = (from, name) => {
    const to = join(out, name + extname(from).toLowerCase());
    copyFileSync(from, to);
    return to;
  };
  const files = { [next]: put(o.next, next) };
  if (o.current) {
    const other = next === "A" ? "B" : "A";
    files[other] = put(o.current, other);
  }
  const lines = [
    "`.claude/agents/art-critic.md`의 본문이 네 역할이다. 그 파일과 `.claude/skills/artwork-craft/references/critic.md`만 읽고 다른 파일은 읽지 않는다.",
    `테마: ${o.theme}`,
    ...Object.keys(files).sort().map((s) => `${s}: ${files[s]}`),
    `기준선(완성도의 자): ${put(base, "baseline")}`,
  ];
  if (o.target) lines.push(`목표 그림: ${put(o.target, "target")}`);
  if (o.motion) lines.push(`${next}의 연속 장면: ${put(o.motion, "motion")}`);
  else lines.push("정지 그림만 있다. motion은 미확인으로 적는다.");
  if (!o.current) lines.push("B는 없다. A만 평가하고 winner와 margin은 뺀다.");
  lines.push("답은 JSON 하나만.");
  // 답을 아는 파일은 평가자가 여는 폴더 밖에 둔다
  const key = { work: o.work, method: o.method, candidate: o.candidate, view: o.view, theme: o.theme, next, current: Boolean(o.current) };
  writeFileSync(`${out}.key.json`, JSON.stringify(key, null, 2));
  console.log(`새 맥락의 에이전트(art-critic)에 줄 사이의 글만 준다. 의도, 회차, 어느 쪽이 새것인지는 말하지 않는다.\n---\n${lines.join("\n")}\n---\n답을 파일로 저장한 뒤: node scripts/gfx/critic.mjs record ${out} <답.json>`);
}

function record(dir, file, art) {
  const keyFile = `${resolve(dir)}.key.json`;
  const key = JSON.parse(readFileSync(keyFile, "utf8"));
  const answer = JSON.parse(readFileSync(file, "utf8"));
  const bad = answerProblems(answer, key.current ? ["A", "B"] : ["A"], art);
  if (bad.length) throw new Error(`답이 빠졌다. 직접 채우지 말고 다시 평가받는다:\n- ${bad.join("\n- ")}`);
  mkdirSync(REVIEW_DIR, { recursive: true });
  const path = join(REVIEW_DIR, `${key.work}.json`);
  const doc = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : { work: key.work, theme: key.theme, records: [] };
  const r = { at: new Date().toISOString(), method: key.method, candidate: key.candidate, view: key.view, ...unblind(answer, key, art) };
  doc.records.push(r);
  doc.decision = decide(doc.records, art);
  writeFileSync(path, `${JSON.stringify(doc, null, 2)}\n`);
  rmSync(keyFile);
  console.log(`${key.work} ${key.candidate} ${key.view}: ${r.pass ? "통과" : "미달"}${r.ahead ? ` (현재 대비 ${r.ahead})` : ""}${r.weak.length ? `, 약한 축 ${r.weak.join(", ")}` : ""}`);
  console.log(`가장 약한 곳: ${r.worst}\n다음: ${doc.decision.next} — ${doc.decision.why}`);
}

function main([cmd, ...rest]) {
  const art = loadArt();
  if (cmd === "pack") {
    const o = {};
    for (let i = 0; i < rest.length; i += 2) o[rest[i].replace(/^--/, "")] = rest[i + 1];
    return pack(o, art);
  }
  if (cmd === "record" && rest.length === 2) return record(rest[0], rest[1], art);
  if (cmd === "status") {
    for (const d of readReviews()) {
      if (rest[0] && d.work !== rest[0]) continue;
      const n = decide(d.records, art);
      console.log(`${d.work}: ${n.next} — ${n.why}`);
    }
    return;
  }
  throw new Error("사용법: critic.mjs pack … | record <DIR> <답.json> | status [<id>]");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
