/**
 * 2:2 팀전 노출 플래그(D-1580). 기본 꺼짐. 켜는 법: 주소에 `?team=1`(이 브라우저에 저장) / `?team=0`(해제).
 * 운영 활성화는 검증 뒤 기본값을 바꾸는 별도 변경으로 한다.
 */
const KEY = "yachtlab.flag.team2v2";
export function teamModeEnabled(): boolean {
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? "").get("team") ?? new URLSearchParams((globalThis.location?.hash ?? "").split("?")[1] ?? "").get("team");
    if (q === "1") globalThis.localStorage?.setItem(KEY, "1");
    if (q === "0") globalThis.localStorage?.removeItem(KEY);
    return globalThis.localStorage?.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
