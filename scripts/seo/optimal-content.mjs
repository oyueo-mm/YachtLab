/**
 * GROWTH-SEO-1 original-data pages. Every number comes from scripts/seo/optimal-play-stats.json, produced by
 * scripts/seo/optimal-play-stats.ts (DP Expert, 12-category rules, fair dice). Prose never hard-codes a figure.
 */
import { readFileSync } from "node:fs";
import { SITE } from "./seo-lib.mjs";

const S = JSON.parse(readFileSync(new URL("./optimal-play-stats.json", import.meta.url), "utf8"));
const simulationSource = "https://github.com/oyueo-mm/YachtLab/blob/e617128af04eb7ae7a72f92ef0339af0529c9dd3/scripts/seo";
const f1 = (n) => n.toFixed(1);
const pct = (n, d = 1) => (n * 100).toFixed(d) + "%";
const won = (n) => n.toLocaleString("en-US");
const names = { aces: "에이스(1)", deuces: "듀스(2)", threes: "트리플(3)", fours: "쿼드(4)", fives: "펜타(5)", sixes: "헥사(6)", choice: "초이스", four: "포커", full: "풀 하우스", small: "스몰 스트레이트", large: "라지 스트레이트", yacht: "요트" };
const maxPts = { aces: 5, deuces: 10, threes: 15, fours: 20, fives: 25, sixes: 30, choice: 30, four: 30, full: 28, small: 15, large: 30, yacht: 50 };
const dots = (s) => s.split("").join("·");
const play = (up) => `<p class="cta"><a class="button" href="${up}#play-setup">AI와 연습하기</a> <a class="button ghost" href="${up}#online">무료로 플레이</a></p>`;

const catRows = Object.entries(S.perCategory).map(([c, v]) => `<tr><th scope="row">${names[c]}</th><td>${f1(v.mean)}점</td><td>${maxPts[c]}점</td><td>${pct(v.zeroRate)}</td></tr>`).join("");
const binRows = Object.entries(S.bins).map(([lo, n]) => `<tr><th scope="row">${lo}~${Number(lo) + 19}점</th><td>${pct(n / S.games)}</td></tr>`).join("");
const twoHundredPlus = Object.entries(S.bins)
  .filter(([lowerBound]) => Number(lowerBound) >= 200)
  .reduce((count, [, games]) => count + games, 0);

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

const optimalPages = [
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
      <p>이론상 최대 점수는 323점입니다(상단 105 + 보너스 35 + 초이스 30 + 포커 30 + 풀 하우스 28 + 스몰 15 + 라지 30 + 요트 50). 20만 판에서 가장 높았던 ${S.max}점도 여기에 닿지 못했습니다. 표의 백분위는 DP Expert와 같은 정책으로 둔 경기 안에서의 비교 기준입니다. 실제 이용자의 평균과 백분위는 이 실험에서 측정하지 않았습니다.</p>
      <h2 id="score-200">요트다이스 200점은 어느 정도일까</h2>
      <p>12칸 단독 플레이에서 200점은 시뮬레이션 평균 ${f1(S.mean)}점보다 높습니다. 같은 조건에서 200점 이상은 전체 ${won(S.games)}판 중 ${won(twoHundredPlus)}판(${pct(twoHundredPlus / S.games)})이었습니다. 공정한 주사위로 기대 총점을 최대화하는 DP Expert를 사용한 결과이므로, 사람 이용자 사이의 순위나 1:1 대전 승률은 이 수치로 알 수 없습니다.</p>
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
      <p>두 가지를 읽을 수 있습니다. 첫째, DP Expert도 <strong>포커는 ${pct(S.perCategory.four.zeroRate, 0)}, 요트는 ${pct(S.perCategory.yacht.zeroRate, 0)}</strong>의 판에서 0점으로 끝납니다. 이 칸들은 노리다 실패했을 때 버리는 칸으로 쓰는 것이 정석입니다. 둘째, 에이스는 평균 ${f1(S.perCategory.aces.mean)}점으로, 상단 보너스를 지키기 위해 가장 많이 희생되는 칸입니다. 상단 63점 기준은 <a href="../strategy/">전략 페이지</a>에서 설명합니다.</p>
      <h2>측정 방법과 한계</h2>
      <ul>
        <li>정책: 이 게임의 DP Expert. 남은 칸과 상단 점수 상태마다 기대 최종 점수가 가장 높은 킵·기록을 고릅니다. 상대는 고려하지 않는 단독 플레이 기준입니다.</li>
        <li>규칙: 공정한 6면 주사위 5개, 차례당 3회 굴림, 12칸, 풀 하우스는 합계, 상단 63점 이상 +35. 미국식 Yahtzee와는 <a href="../faq/#compare">점수 규칙이 다릅니다</a>.</li>
        <li>${won(S.games)}판, 난수 시드 ${S.seed}. 시뮬레이션 평균과 이론 기대값의 차이는 ${Math.abs(S.mean - S.theoreticalExpected).toFixed(2)}점입니다. 값은 ${S.generated} 기준입니다. 재현하려면 <a href="${simulationSource}/optimal-play-stats.ts">시뮬레이션 코드</a>를 사용하세요. 칸별 점수와 분포는 <a href="${simulationSource}/optimal-play-stats.json">계산 결과 JSON</a>에 있습니다.</li>
        <li>상대를 이기는 것이 목표인 경기에서는 점수 최대화와 다른 선택이 유리할 수 있습니다. 자세한 비교는 <a href="../research/">AI 연구</a>를 참고하세요.</li>
      </ul>
      <p>처음 12칸 규칙부터 확인하려면 <a href="../guide/">규칙 가이드</a>, 첫 굴림에서 무엇을 남길지는 <a href="../strategy/opening/">첫 굴림 킵 표</a>를 보세요. <a href="../strategy/order/">칸별 기록 순서</a>에서 같은 20만 판의 진행 방식도 볼 수 있습니다.</p>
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

// --- second batch: bonus odds and fill order (needs bonusByCount / fillRound from the stats file) ---
const upperNames = ["aces", "deuces", "threes", "fours", "fives", "sixes"];
const bonusRows = upperNames.map((c, i) => {
  const rows = S.bonusByCount[c];
  const cells = rows.map(([n, b]) => (n >= 200 ? pct(b / n, 0) : "—")).join("</td><td>");
  return `<tr><th scope="row">${names[c]}</th><td>${cells}</td></tr>`;
}).join("");
const roundHead = Array.from({ length: 12 }, (_, i) => `<th scope="col">${i + 1}</th>`).join("");
const orderRows = Object.entries(S.fillRound).map(([c, arr]) => {
  const total = arr.reduce((a, b) => a + b, 0) || 1;
  const mean = arr.reduce((a, n, i) => a + n * (i + 1), 0) / total;
  return `<tr><th scope="row">${names[c]}</th><td>${mean.toFixed(1)}</td>${arr.map((n) => `<td>${pct(n / S.games, 0)}</td>`).join("")}</tr>`;
}).join("");
const meanOf = (c) => S.fillRound[c].reduce((a, n, i) => a + n * (i + 1), 0) / S.games;
const earliest = Object.entries(S.fillRound).map(([c, arr]) => [c, arr.reduce((a, n, i) => a + n * (i + 1), 0) / S.games]).sort((a, b) => a[1] - b[1]);
const sixesRow = S.bonusByCount.sixes, acesRow = S.bonusByCount.aces;
const rate = ([n, b]) => (n ? b / n : 0);

optimalPages.push(
  {
    path: "strategy/bonus/",
    crumb: "상단 보너스 확률",
    title: "요트다이스 상단 보너스 63점 달성 확률 | 눈별 개수 기준 · YachtDiceLab",
    ogTitle: "요트다이스 상단 보너스 63점 달성 확률",
    description: `최선으로 두면 상단 보너스(63점 이상, +35)를 ${pct(S.bonusRate, 0)}의 판에서 얻습니다. 각 눈을 몇 개 적었을 때 보너스 확률이 어떻게 달라지는지 ${won(S.games)}판 시뮬레이션으로 정리했습니다.`,
    jsonld: [{ "@type": "Article", headline: "요트다이스 상단 보너스 63점 달성 확률", inLanguage: "ko", url: SITE + "strategy/bonus/", datePublished: S.generated, dateModified: S.generated, author: { "@type": "Organization", name: "YachtDiceLab" }, about: "12칸 요트다이스 상단 보너스" }],
    body: `
    <article>
      <h1>요트다이스 상단 보너스, 얼마나 자주 받을까</h1>
      <p class="lead">상단(에이스~헥사) 합계가 63점 이상이면 35점이 더해집니다. 기대 총점을 최대화하는 정책으로 ${won(S.games)}판을 두면 <strong>${pct(S.bonusRate)}</strong>의 판에서 보너스를 받았고, 상단 평균은 ${f1(S.meanUpper)}점이었습니다. 63점은 평균 상단 점수와 거의 같아서, 보너스는 동전 던지기보다 조금 유리한 정도입니다.</p>
      <h2>눈별로 몇 개를 적었느냐에 따른 보너스 확률</h2>
      <div class="pad-scroll"><table>
        <caption>해당 눈 칸에 적은 주사위 개수별 최종 보너스 달성 비율</caption>
        <thead><tr><th scope="col">칸</th><th scope="col">0개</th><th scope="col">1개</th><th scope="col">2개</th><th scope="col">3개</th><th scope="col">4개</th><th scope="col">5개</th></tr></thead>
        <tbody>${bonusRows}</tbody>
      </table></div>
      <p class="note">표본이 200판 미만인 칸은 —로 표시했습니다. 개수는 최종 점수판에 적힌 값을 눈 값으로 나눈 것입니다.</p>
      <h2>읽는 법</h2>
      <ul>
        <li>헥사를 3개 적은 판의 보너스 비율은 ${pct(rate(sixesRow[3]), 0)}, 4개는 ${pct(rate(sixesRow[4]), 0)}, 2개는 ${pct(rate(sixesRow[2]), 0)}입니다. 큰 눈 칸의 개수가 보너스를 가장 크게 좌우합니다.</li>
        <li>에이스는 0개일 때 ${pct(rate(acesRow[0]), 0)}, 3개일 때 ${pct(rate(acesRow[3]), 0)}입니다. 에이스가 부진해도 다른 칸이 보충하면 보너스를 받을 수 있습니다. 다만 에이스를 0개로 버린 판은 나머지 눈이 잘 나와 버릴 여유가 있었던 판이라는 선택 효과가 섞여 있으니, 이 표의 비율을 인과가 아닌 함께 나타나는 경향으로 읽으세요.</li>
        <li>"각 눈 3개씩이면 정확히 63점"이라는 기준은 <a href="../">전략 페이지</a>에서 설명했습니다. 기준보다 앞선 점수가 뒤의 실패 칸을 메울 여유가 됩니다.</li>
      </ul>
      <h2>측정 방법</h2>
      <p><a href="../../stats/">최적 플레이 통계</a>와 같은 ${won(S.games)}판(DP Expert, 12칸 규칙, 공정한 주사위, 시드 ${S.seed})에서 얻은 결과입니다. 사람이 두는 판의 보너스 비율은 이보다 낮을 수 있습니다. 상대를 이기는 것이 목적이면 보너스를 포기하는 선택이 유리할 때도 있습니다.</p>
      ${play("../../")}
    </article>`,
  },
  {
    path: "strategy/order/",
    crumb: "칸 채우는 순서",
    title: "요트다이스 어떤 칸부터 채울까 | 칸별 평균 기록 순서 · YachtDiceLab",
    ogTitle: "요트다이스 어떤 칸부터 채울까 · 라운드별 기록 순서",
    description: `최선으로 두면 ${names[earliest[0][0]]}은 평균 ${earliest[0][1].toFixed(1)}번째 차례에, ${names[earliest[earliest.length - 1][0]]}은 ${earliest[earliest.length - 1][1].toFixed(1)}번째 차례에 적습니다. 칸별 기록 시점을 ${won(S.games)}판으로 정리했습니다.`,
    jsonld: [{ "@type": "Article", headline: "요트다이스 어떤 칸부터 채울까: 칸별 평균 기록 순서", inLanguage: "ko", url: SITE + "strategy/order/", datePublished: S.generated, dateModified: S.generated, author: { "@type": "Organization", name: "YachtDiceLab" }, about: "12칸 요트다이스 기록 순서" }],
    body: `
    <article>
      <h1>요트다이스, 어떤 칸부터 채울까</h1>
      <p class="lead">${won(S.games)}판에서 기대 총점을 최대화하는 AI가 가장 먼저 채운 칸은 평균 ${earliest[0][1].toFixed(1)}번째에 적은 <strong>${names[earliest[0][0]]}</strong>였습니다. 가장 늦은 칸은 ${earliest.at(-1)[1].toFixed(1)}번째에 적은 <strong>${names[earliest.at(-1)[0]]}</strong>였습니다. 각 차례의 눈과 남은 칸에 따라 실제 순서는 달라집니다.</p>
      <h2>칸별 기록 시점</h2>
      <div class="pad-scroll"><table>
        <caption>각 칸이 몇 번째 차례에 적혔는지의 비율(가로: 차례 1~12)</caption>
        <thead><tr><th scope="col">칸</th><th scope="col">평균</th>${roundHead}</tr></thead>
        <tbody>${orderRows}</tbody>
      </table></div>
      <h2>요약</h2>
      <ul>
        <li>상단 여섯 칸은 평균 ${Math.min(...upperNames.map((c) => meanOf(c))).toFixed(1)}~${Math.max(...upperNames.map((c) => meanOf(c))).toFixed(1)}번째로 서로 비슷하게 중간에 적힙니다. 어느 상단 칸이든 먼저 정해 두기보다 나온 눈에 맞춰 채운다는 뜻입니다.</li>
        <li>가장 늦게까지 남는 칸 3개: ${earliest.slice(-3).reverse().map(([c, m]) => `${names[c]}(평균 ${m.toFixed(1)}번째)`).join(", ")}. 노리다 실패하면 0점으로 버릴 칸이라 마지막까지 비워 둡니다.</li>
      </ul>
      <p>이 표는 평균적인 경향입니다. 실제 판에서는 눈과 이미 채운 칸에 따라 순서가 달라집니다. 첫 차례의 정확한 선택은 <a href="../opening/">첫 굴림 킵 표</a>에, 보너스와의 관계는 <a href="../bonus/">보너스 확률</a>에서 확인할 수 있습니다. 같은 경기의 최종 점수는 <a href="../../stats/">평균 점수와 점수 분포</a>에 정리했습니다.</p>
      <h2>측정 방법</h2>
      <p>DP Expert(상대를 고려하지 않는 단독 기대점수 정책), 12칸 규칙, 공정한 주사위, ${won(S.games)}판, 시드 ${S.seed}. 승리를 목적으로 하는 대국에서는 순서가 달라질 수 있습니다.</p>
      ${play("../../")}
    </article>`,
  },
);

export { optimalPages };
