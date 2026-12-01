// ECONOMY-3 tables: node scripts/economy/report-econ3.mjs docs/economy/results/econ3.json docs/economy/ECONOMY-3-TABLES.md
import fs from "node:fs";
const j = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const E = j.earn.eval, Sp = j.spend.eval, L = j.personas.reduce((a, p) => ({ ...a, [p.id]: p.label }), {});
const n = (x) => Math.round(x).toLocaleString("en-US");
const f = (x) => (x.p50 >= 9999 ? "미도달" : x.p50) + (x.unreached > 0.05 && x.p50 < 9999 ? ` (${Math.round(x.unreached * 100)}% 미도달)` : "");
const row = (a) => "| " + a.join(" | ") + " |";
const out = [];
const P1 = ["trial","m5","m10","m15","m20","m30","m45","m60","m120","m240","w1","w2","weekend","friendN","offN","guest","returning","t15_old","t60_old"];
out.push("### T1 기준선(BAL) 획득: 코인 중앙값(가입 후 일수) · 보석 · 플레이 1시간당");
out.push(row(["유형","1일","7일","30일","90일","365일","보석 30일","보석 365일","코인/플레이시간"]), row(Array(9).fill("---")));
for (const p of P1) { const b = E[p].BAL; out.push(row([L[p], ...[1,7,30,90,365].map((d) => n(b.coinsAtDays[d].p50)), n(b.gemsAtDays[30].p50), n(b.gemsAtDays[365].p50), n(b.perHour.p50)])); }
out.push("", "### T2 누적 플레이 시간별 코인 중앙값(BAL → HYBRID)");
out.push(row(["유형", ...j.grids.minutes.map((m) => m >= 60 ? `${m/60}시간` : `${m}분`)]), row(Array(11).fill("---")));
for (const p of ["m10","m20","m60","m240","w1","guest"]) for (const e of ["BAL","BAL-HYBRID"]) out.push(row([`${L[p]} ${e}`, ...j.grids.minutes.map((m) => { const x = E[p][e].coinsAtMinutes[m]; return x.n ? n(x.p50) : "-"; })]));
const PK = [["P-CUR","현행(CURRENT=BAL)"],["P-A","가격 A"],["P-B","가격 B"],["P-C","가격 C"],["P-R","가격 R"],["PKG:BAL-PRICE","BAL-PRICE(R+강화 차등)"],["PKG:BAL-PRICE-B","가격 B+강화 30·60"],["PKG:BAL-SCORE","BAL-SCORE"],["PKG:BAL-LIGHT","BAL-LIGHT"],["PKG:BAL-START","BAL-START"],["PKG:BAL-START-LIGHT","START+LIGHT(가격 유지)"],["PKG:BAL-HYBRID-B","HYBRID(가격 B)"],["PKG:BAL-HYBRID-LITE","HYBRID-LITE(R+점수)"],["PKG:BAL-HYBRID","BAL-HYBRID"]];
for (const p of ["m10","m20","m30","m60","w2","t15_old"]) {
  out.push("", `### T3 목표 도달 일수 중앙값 — ${L[p]} (저축 = 그 상품만 모을 때 / 순서 구매 = 일반→고급→영웅 주사위→영웅 보드→Lv.3 강화→전설→신화)`);
  out.push(row(["패키지","첫 상품","고급(저축)","영웅(저축)","전설(저축)","신화(저축)","영웅 주사위+보드 Lv.3(저축)","영웅(순서)","영웅 Lv.3(순서)","전설(순서)","신화(순서)"]), row(Array(11).fill("---")));
  for (const [c, lab] of PK) { const r = Sp[p][c + "|ladder"]; if (!r) continue; const d = r.days; out.push(row([lab, f(d.firstAny), f(d.saveRare), f(d.saveEpic), f(d.saveLegendary), f(d.saveMythic), f(d.saveComboEpicMax), f(d.epic), f(d.upgLv3), f(d.legendary), f(d.mythic)])); }
}
out.push("", "### T4 강화 비용 규칙 (하루 20분 / 30분 / 1시간, 순서 구매)");
out.push(row(["가격+강화","20분: 영웅 Lv.3","20분: 주사위+보드 Lv.3(저축)","20분: 전설","30분: 영웅 Lv.3","1시간: 영웅 Lv.3","전체 카탈로그 강화비"]), row(Array(7).fill("---")));
for (const c of ["P-CUR","P-CUR+U-30","P-CUR+U-20","P-CUR+U-TIER","P-CUR+U-GROW","P-R","P-R+U-30","P-R+U-20","P-R+U-TIER","P-R+U-GROW"]) { const [pp, uu] = c.includes("+") ? c.split("+") : [c, "U-CUR"]; const g = (p, k) => f(Sp[p][c + "|ladder"].days[k]); out.push(row([c, g("m20","upgLv3"), g("m20","saveComboEpicMax"), g("m20","legendary"), g("m30","upgLv3"), g("m60","upgLv3"), n(j.catalog[`${pp}+${uu}`].upgrade)])); }
out.push("", "### T5 점수 연동 규칙 (빠른 대전, 하루 첫 10판 구간, 오늘의 경기 보너스 4 포함)");
out.push(row(["규칙","입문 판당","초급","중급","상급","의도적 0점 처리(4분) 판당","1시간당 정직(중급)/0점 처리","200점 패배","110점 패배"]), row(Array(9).fill("---")));
for (const [k, v] of Object.entries(j.abuse)) out.push(row([k, v.beginner.perMatch.toFixed(1), v.casual.perMatch.toFixed(1), v.intermediate.perMatch.toFixed(1), v.strong.perMatch.toFixed(1), v.dump.perMatch.toFixed(1), `${n(v.intermediate.perHour)} / ${n(v.dump.perHour)}`, v.lossAt200, v.beginnerLoss]));
out.push("", "### T6 신규 사용자 코호트(가정 비중) 평균 코인·보석 — 일수별, BAL 대비");
out.push(row(["획득안","7일","30일","90일","365일","보석 365일"]), row(Array(6).fill("---")));
const C = j.cohort.eval;
for (const e of Object.keys(C)) out.push(row([e, ...[7,30,90,365].map((d) => `${n(C[e][d].coins)} (${C[e][d].coins / C.BAL[d].coins >= 1 ? "+" : ""}${((C[e][d].coins / C.BAL[d].coins - 1) * 100).toFixed(1)}%)`), n(C[e][365].gems)]));
out.push("", "### T6b 유형별 365일 코인 평균 변화 (BAL 대비)");
const EP = ["BAL-SCORE","BAL-LIGHT","BAL-START","BAL-HYBRID"];
out.push(row(["유형","BAL",...EP]), row(Array(6).fill("---")));
for (const p of ["m5","m10","m20","m30","m60","m120","m240","w1","weekend","friendN","offN","guest","t15_old"]) { const b = E[p].BAL.coinsAtDays[365].mean; out.push(row([L[p], n(b), ...EP.map((e) => `${((E[p][e].coinsAtDays[365].mean / b - 1) * 100).toFixed(1)}%`)])); }
out.push("", "### T7 뽑기: 새 상품 표시가치/순비용(보유율 f), 새 상품 1개당 순비용, 특정 상품(표준 풀)");
for (const pr of ["P-CUR","P-R","P-B"]) {
  const t = j.draw.byPrice[pr];
  out.push(`가격표 ${pr}: 등급 평균가 ${Object.entries(t.tierListValue).map(([k, v]) => `${k} ${n(v)}`).join(" · ")}`);
  out.push(row(["규칙","f=0 가치/코인","f=0.5","f=0.9","새 상품당 순비용 f=0/0.5/0.9","전체 190종 수집 중앙값(회 / 순코인)","특정 전설 기대(직접가 대비)","특정 신화"]), row(Array(8).fill("---")));
  for (const [k, x] of Object.entries(t.rules)) { const b = x.byOwnedFraction; out.push(row([k, b["0"].newListValuePerCoin.toFixed(2), b["0.5"].newListValuePerCoin.toFixed(2), b["0.9"].newListValuePerCoin.toFixed(2), `${n(b["0"].netCostPerNewItem)} / ${n(b["0.5"].netCostPerNewItem)} / ${n(b["0.9"].netCostPerNewItem)}`, `${n(x.fullPool.draws.p50)} / ${n(x.fullPool.netCoins.p50)}`, `${x.targetItem.legendary.ratioGrossToDirect.toFixed(1)}배`, `${x.targetItem.mythic.ratioGrossToDirect.toFixed(0)}배`])); }
}
out.push("", "### T7b 뽑기 병행 사용자(활동일마다 1회) 보유 상품 수 90/365일 · 뽑기·중복 · 365일 잔액");
out.push(row(["가격+뽑기","하루 20분","하루 1시간","하루 2시간"]), row(Array(4).fill("---")));
for (const c of ["P-CUR","P-R","P-CUR+D-200-20","P-CUR+D-150-30","P-CUR+D-100-50","P-CUR+D-250-T","P-CUR+D-250-DP","P-R+D-250-T","P-R+D-250-DP"]) out.push(row([c, ...["m20","m60","m120"].map((p) => { const r = Sp[p][c + "|drawer"]; return r ? `${n(r.owned[90].p50)}/${n(r.owned[365].p50)}종 · ${n(r.draws.mean)}회 중복 ${n(r.dups.mean)} · 잔액 ${n(r.balance[365].p50)}` : "-"; })]));
out.push("", "### T8 보석(다이아)", "```", JSON.stringify(j.gem.byTier), "gem-only: " + j.gem.gemOnly.join(", "), "premium draw: " + JSON.stringify(j.draw.gemPremiumDraw), "atLeastOne: " + JSON.stringify(j.draw.atLeastOne), "```");
out.push("", "### T8b 보석 중앙값 (일수)");
out.push(row(["유형","7","14","30","60","90","180","365","출처(연, 업적/퀘스트/C5)"]), row(Array(9).fill("---")));
for (const p of ["m10","m20","m30","m60","m120","w1","weekend","offN","guest","t15_old"]) { const b = E[p].BAL; const g = b.gemsBySourcePerUserYear; out.push(row([L[p], ...[7,14,30,60,90,180,365].map((d) => n(b.gemsAtDays[d].p50)), `${n(g.achievement ?? 0)} / ${n(g.quest ?? 0)} / ${n(g.c5 ?? 0)}`])); }
out.push("", "### T9 가격 인하 시 차액 환급 부담(현행가 순서 구매 기록 기준, 계정당 평균 코인)");
out.push(row(["새 가격","유형","최근 30일 구매분","최근 90일","365일 전체"]), row(Array(5).fill("---")));
for (const [k, v] of Object.entries(j.protection)) { const [pk, p] = k.split("|"); if (!["m20","m30","m60","m120","t15_old","t60_old"].includes(p)) continue; out.push(row([pk, L[p], n(v.last30.mean), n(v.last90.mean), n(v.last365.mean)])); }
out.push("", "### T10 장기 안정성: 전체 카탈로그(구매+Lv.3) 대비 연 획득, 순서 구매 후 365일 미사용 잔액 중앙값");
out.push(row(["가격+강화","카탈로그 총액","2시간 유형 소진 연수","4시간 유형","미사용 잔액 20분/1시간/2시간/4시간"]), row(Array(5).fill("---")));
for (const [c, cat] of [["P-CUR","P-CUR+U-CUR"],["P-A","P-A+U-CUR"],["P-B","P-B+U-CUR"],["P-C","P-C+U-CUR"],["P-R","P-R+U-CUR"],["PKG:BAL-PRICE","P-R+U-TIER"],["PKG:BAL-HYBRID","P-R+U-TIER"]]) { const tot = j.catalog[cat].total; const e120 = E.m120[c === "PKG:BAL-HYBRID" ? "BAL-HYBRID" : "BAL"].coinsAtDays[365].mean, e240 = E.m240[c === "PKG:BAL-HYBRID" ? "BAL-HYBRID" : "BAL"].coinsAtDays[365].mean; out.push(row([c, n(tot), (tot / e120).toFixed(1), (tot / e240).toFixed(1), ["m20","m60","m120","m240"].map((p) => n(Sp[p][c + "|ladder"].balance[365].p50)).join(" / ")])); }
fs.writeFileSync(process.argv[3], out.join("\n") + "\n");
