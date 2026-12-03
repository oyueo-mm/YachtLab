/**
 * GROWTH-SEO-1 original-data pages. Every number comes from scripts/seo/optimal-play-stats.json, produced by
 * scripts/seo/optimal-play-stats.ts (DP Expert, 12-category rules, fair dice). Prose never hard-codes a figure.
 */
import { readFileSync } from "node:fs";
import { SITE } from "./seo-lib.mjs";

const S = JSON.parse(readFileSync(new URL("./optimal-play-stats.json", import.meta.url), "utf8"));
const f1 = (n) => n.toFixed(1);
const pct = (n, d = 1) => (n * 100).toFixed(d) + "%";
const won = (n) => n.toLocaleString("en-US");
const names = { aces: "에이스(1)", deuces: "듀스(2)", threes: "트리플(3)", fours: "쿼드(4)", fives: "펜타(5)", sixes: "헥사(6)", choice: "초이스", four: "포커", full: "풀 하우스", small: "스몰 스트레이트", large: "라지 스트레이트", yacht: "요트" };
const maxPts = { aces: 5, deuces: 10, threes: 15, fours: 20, fives: 25, sixes: 30, choice: 30, four: 30, full: 28, small: 15, large: 30, yacht: 50 };
const dots = (s) => s.split("").join("·");
const play = (up) => `<p class="cta"><a class="button" href="${up}#offline">AI와 연습하기</a> <a class="button ghost" href="${up}#online">무료로 플레이</a></p>`;

const catRows = Object.entries(S.perCategory).map(([c, v]) => `<tr><th scope="row">${names[c]}</th><td>${f1(v.mean)}점</td><td>${maxPts[c]}점</td><td>${pct(v.zeroRate)}</td></tr>`).join("");
const binRows = Object.entries(S.bins).map(([lo, n]) => `<tr><th scope="row">${lo}~${Number(lo) + 19}점</th><td>${pct(n / S.games)}</td></tr>`).join("");

// Opening table: group the 252 first rolls by the DP Expert's decision.
const label = (o) => (o.action === "reroll" ? (o.keep ? `${dots(o.keep)} 킵` : "모두 다시 굴림") : `바로 기록: ${names[o.action.slice(6)]}`);
const groups = new Map();
for (const o of S.opening) {
  const g = groups.get(label(o)) ?? { label: label(o), n: 0, p: 0, v: 0 };
  g.n++; g.p += o.prob; g.v += o.prob * o.value;
  groups.set(label(o), g);
}
const groupList = [...groups.values()].sort((a, b) => b.p - a.p);
const top = groupList.slice(0, 12);
const groupRows = top.map((g) => `<tr><th scope="row">${g.label}</th><td>${g.n}가지</td><td>${pct(g.p)}</td></tr>`).join("");
const keepSize = (o) => o.keep.length;
const bySize = [0, 1, 2, 3, 4].map((k) => S.opening.filter((o) => o.action === "reroll" && keepSize(o) === k).reduce((a, o) => a + o.prob, 0));
const scoreNow = S.opening.filter((o) => o.action !== "reroll").reduce((a, o) => a + o.prob, 0);
const fullRows = S.opening.map((o) => `<tr><th scope="row">${dots(o.dice)}</th><td>${label(o)}</td><td>${pct(o.prob, 2)}</td></tr>`).join("");
const ex = (d) => S.opening.find((o) => o.dice === d);

export const optimalPages = [
  {
    path: "stats/",
    crumb: "최적 플레이 통계",
    title: "요트다이스 평균 점수는 몇 점? 최적 플레이 20만 판 통계 · YachtDiceLab",
    ogTitle: "요트다이스 평균 점수와 만점 · 최적 플레이 20만 판 통계",
    description: `12칸 요트다이스에서 끝까지 최선으로 두면 평균 ${f1(S.mean)}점, 상단 보너스는 ${pct(S.bonusRate, 0)}, 요트는 ${pct(S.yachtRate, 0)}입니다. 20만 판 시뮬레이션으로 점수 분포와 칸별 평균·0점 비율을 정리했습니다.`,
    jsonld: [{ "@type": "Article", headline: "요트다이스 평균 점수는 몇 점? 최적 플레이 20만 판 통계", inLanguage: "ko", url: SITE + "stats/", datePublished: S.generated, dateModified: S.generated, author: { "@type": "Organization", name: "YachtDiceLab" }, about: "12칸 요트다이스 점수 분포" }],
    body: `
    <article>
      <h1>요트다이스 평균 점수는 몇 점일까: 최적 플레이 통계</h1>
      <p class="lead">혼자 하는 12칸 요트다이스에서 매 순간 기대 총점이 가장 높은 선택만 하면 평균 <strong>${f1(S.mean)}점</strong>이 나옵니다. 이론값은 ${S.theoreticalExpected.toFixed(2)}점이고, 이 페이지의 수치는 같은 정책으로 ${won(S.games)}판을 실제로 시뮬레이션한 결과입니다. 내 점수가 어느 정도인지 가늠할 때 쓰세요.</p>
      <h2>한눈에 보는 결과</h2>
      <table>
        <caption>${won(S.games)}판 시뮬레이션 (공정한 주사위, 혼자 플레이)</caption>
        <thead><tr><th scope="col">항목</th><th scope="col">값</th></tr></thead>
        <tbody>
          <tr><th scope="row">평균 점수</th><td>${f1(S.mean)}점 (표준편차 ${f1(S.sd)})</td></tr>
          <tr><th scope="row">중앙값</th><td>${S.median}점</td></tr>
          <tr><th scope="row">하위 5% · 25%</th><td>${S.p05}점 · ${S.p25}점 이하</td></tr>
          <tr><th scope="row">상위 25% · 5% · 1%</th><td>${S.p75}점 · ${S.p95}점 · ${S.p99}점 이상</td></tr>
          <tr><th scope="row">관측된 최저 · 최고</th><td>${S.min}점 · ${S.max}점</td></tr>
          <tr><th scope="row">상단 보너스(63점 이상) 달성</th><td>${pct(S.bonusRate)} (상단 평균 ${f1(S.meanUpper)}점)</td></tr>
          <tr><th scope="row">요트(50점) 성공</th><td>${pct(S.yachtRate)}</td></tr>
          <tr><th scope="row">라지 · 스몰 스트레이트 성공</th><td>${pct(S.largeRate)} · ${pct(S.smallRate)}</td></tr>
        </tbody>
      </table>
      <p>이론상 최대 점수는 323점입니다(상단 105 + 보너스 35 + 초이스 30 + 포커 30 + 풀 하우스 28 + 스몰 15 + 라지 30 + 요트 50). 20만 판에서 가장 높았던 ${S.max}점도 여기에 닿지 못했습니다. 이 값은 계산으로 얻은 상한에 가까운 기준이므로, 사람이 직접 둘 때 평균이 이보다 낮은 것은 자연스럽습니다. 위 분포에서 하위 25%인 ${S.p25}점 안팎이라면 무난한 편으로 볼 수 있습니다.</p>
      <h2>점수 분포</h2>
      <table>
        <caption>최종 점수 구간별 비율</caption>
        <thead><tr><th scope="col">구간</th><th scope="col">비율</th></tr></thead>
        <tbody>${binRows}</tbody>
      </table>
      <h2>칸별 평균 점수와 0점 비율</h2>
      <table>
        <caption>한 판에서 각 칸에 적힌 점수</caption>
        <thead><tr><th scope="col">칸</th><th scope="col">평균</th><th scope="col">최대</th><th scope="col">0점 비율</th></tr></thead>
        <tbody>${catRows}</tbody>
      </table>
      <p>두 가지를 읽을 수 있습니다. 첫째, 잘 두는 사람도 <strong>포커는 ${pct(S.perCategory.four.zeroRate, 0)}, 요트는 ${pct(S.perCategory.yacht.zeroRate, 0)}</strong>의 판에서 0점으로 끝납니다. 이 칸들은 노리다 실패했을 때 버리는 칸으로 쓰는 것이 정석입니다. 둘째, 에이스는 평균 ${f1(S.perCategory.aces.mean)}점으로, 상단 보너스를 지키기 위해 가장 많이 희생되는 칸입니다. 상단 63점 기준은 <a href="../strategy/">전략 페이지</a>에서 설명합니다.</p>
      <h2>측정 방법과 한계</h2>
      <ul>
        <li>정책: 이 게임의 DP Expert. 남은 칸과 상단 점수 상태마다 기대 최종 점수가 가장 높은 킵·기록을 고릅니다. 상대는 고려하지 않는 단독 플레이 기준입니다.</li>
        <li>규칙: 공정한 6면 주사위 5개, 차례당 3회 굴림, 12칸, 풀 하우스는 합계, 상단 63점 이상 +35. 미국식 Yahtzee와는 <a href="../faq/#compare">점수 규칙이 다릅니다</a>.</li>
        <li>${won(S.games)}판, 난수 시드 ${S.seed}. 시뮬레이션 평균과 이론 기대값의 차이는 ${Math.abs(S.mean - S.theoreticalExpected).toFixed(2)}점으로 표본 오차 범위입니다. 값은 ${S.generated} 기준이며 생성 스크립트는 저장소의 <code>scripts/seo/optimal-play-stats.ts</code>입니다.</li>
        <li>상대를 이기는 것이 목표인 경기에서는 점수 최대화와 다른 선택이 유리할 수 있습니다. 자세한 비교는 <a href="../research/">AI 연구</a>를 참고하세요.</li>
      </ul>
      <p>처음 12칸 규칙부터 확인하려면 <a href="../guide/">규칙 가이드</a>, 첫 굴림에서 무엇을 남길지는 <a href="../strategy/opening/">첫 굴림 킵 표</a>를 보세요.</p>
      ${play("../")}
    </article>`,
  },
  {
    path: "strategy/opening/",
    crumb: "첫 굴림 킵 표",
    title: "요트다이스 첫 굴림 킵 표 | 252가지 첫 굴림별 최적 선택 · YachtDiceLab",
    ogTitle: "요트다이스 첫 굴림 킵 표 · 252가지 최적 선택",
    description: "아무 칸도 쓰지 않은 첫 차례에서 다섯 주사위 252가지 조합마다 무엇을 남길지, 기대 총점이 가장 높은 선택을 전수 계산해 표로 정리했습니다.",
    jsonld: [{ "@type": "Article", headline: "요트다이스 첫 굴림 킵 표: 252가지 첫 굴림별 최적 선택", inLanguage: "ko", url: SITE + "strategy/opening/", datePublished: S.generated, dateModified: S.generated, author: { "@type": "Organization", name: "YachtDiceLab" }, about: "12칸 요트다이스 첫 굴림 전략" }],
    body: `
    <article>
      <h1>요트다이스 첫 굴림, 무엇을 남길까</h1>
      <p class="lead">아무 칸도 채우지 않은 첫 차례의 첫 굴림에는 순서를 무시한 다섯 주사위 조합이 252가지 있습니다. 조합마다 기대 최종 점수가 가장 높은 선택을 DP 계산으로 전부 구했습니다. 표본 시뮬레이션이 아니라 전수 계산이며, 12칸 규칙과 공정한 주사위를 가정합니다.</p>
      <h2>가장 자주 나오는 선택</h2>
      <table>
        <caption>첫 굴림에서 선택별 비중(확률 합계)</caption>
        <thead><tr><th scope="col">선택</th><th scope="col">해당 조합</th><th scope="col">첫 굴림 확률</th></tr></thead>
        <tbody>${groupRows}</tbody>
      </table>
      <h2>요약</h2>
      <ul>
        <li>첫 굴림의 ${pct(1 - scoreNow)}는 <strong>바로 칸을 적지 않고 다시 굴립니다</strong>. 첫 차례에 곧바로 점수를 적는 경우는 ${pct(scoreNow, 2)}뿐입니다.</li>
        <li>바로 적는 조합은 라지 스트레이트(1·2·3·4·5 또는 2·3·4·5·6), 요트, 풀 하우스 몇 가지입니다. 1·2·3·4·5가 나오면 라지 스트레이트를 적는 것이 최선입니다(이후 기대 총점 ${f1(ex("12345").value)}점).</li>
        <li>킵하는 주사위 수의 분포: 0개 ${pct(bySize[0])}, 1개 ${pct(bySize[1])}, 2개 ${pct(bySize[2])}, 3개 ${pct(bySize[3])}, 4개 ${pct(bySize[4])}.</li>
        <li>1·2·3·4·6이 나오면 1·2·3·4 네 개를 남기지만, 1·2·3·5·6처럼 연속이 끊기면 5 하나만 남깁니다. 스트레이트를 노릴 때는 길게 이어진 눈을 우선합니다.</li>
      </ul>
      <p>이 표는 <strong>첫 차례 전용</strong>입니다. 칸이 채워질수록 최선의 킵이 달라지므로, 이미 적은 칸에 따라 달라지는 상황은 <a href="../../probability/">확률 계산기</a>와 <a href="../">전략 페이지</a>를 함께 보세요. 평균 점수는 <a href="../../stats/">최적 플레이 통계</a>에 있습니다.</p>
      <h2 id="all">252가지 전체 표</h2>
      <p class="note">눈은 오름차순으로 표기합니다. 킵은 해당 눈을 남기고 나머지를 다시 굴리라는 뜻이며, 같은 눈이 여러 개일 때 어느 주사위를 남기는지는 결과에 영향이 없습니다.</p>
      <table>
        <caption>첫 굴림별 기대 총점 최대 선택</caption>
        <thead><tr><th scope="col">첫 굴림</th><th scope="col">선택</th><th scope="col">확률</th></tr></thead>
        <tbody>${fullRows}</tbody>
      </table>
      <h2>계산 방법</h2>
      <p>이 게임의 DP Expert가 쓰는 가치표(남은 칸 4,096가지 × 상단 점수 64가지)로 각 킵의 기대 최종 점수를 구해 가장 높은 선택을 골랐습니다. 가치표 SHA-256은 <code>${S.dpSha256.slice(0, 16)}…</code>이고, 시작 상태의 이론 기대 총점은 ${S.theoreticalExpected.toFixed(2)}점입니다. 상대의 점수는 보지 않는 단독 플레이 기준입니다.</p>
      ${play("../../")}
    </article>`,
  },
];
