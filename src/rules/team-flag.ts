/**
 * 2:2 팀전 노출 플래그(D-1580). 기본 켜짐(검증 통과 뒤 활성화). 끄는 법: 주소에 `?team=0`(이 브라우저에 저장),
 * 다시 켜기 `?team=1`. 문제가 생기면 이 기본값을 false로 되돌리는 한 줄 변경으로 끈다.
 */
const KEY = "yachtlab.flag.team2v2";
const DEFAULT_ON = true;
export function teamModeEnabled(): boolean {
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? "").get("team") ?? new URLSearchParams((globalThis.location?.hash ?? "").split("?")[1] ?? "").get("team");
    if (q === "1") globalThis.localStorage?.setItem(KEY, "1");
    if (q === "0") globalThis.localStorage?.setItem(KEY, "0");
    const v = globalThis.localStorage?.getItem(KEY);
    return v === "1" ? true : v === "0" ? false : DEFAULT_ON;
  } catch {
    return DEFAULT_ON;
  }
}
