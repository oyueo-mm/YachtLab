type Cat = { label: string; value: number | null; hint?: string };

/** Korean display names for the client-reported PLAY_STATS keys (the keys themselves stay English in the data and exports). */
export const ROUTE_KO: Record<string, string> = {
  home: "홈", tutorial: "튜토리얼", practice: "연습", learn: "학습", online: "온라인", "online-room": "온라인 방", spectate: "관전", "play-setup": "경기 설정", "pvp-setup": "대전 설정",
  play: "경기", pvp: "대전", solo: "혼자 하기", records: "기록", profile: "프로필", account: "계정", shop: "상점", draw: "뽑기", inventory: "보관함", quests: "퀘스트",
  achievements: "업적", rewards: "보상", friends: "친구", suggestions: "건의", mailbox: "우편함", daily: "오늘의 요트", watch: "관전 목록", tournament: "토너먼트",
  analysis: "분석", lab: "연구실", privacy: "개인정보", terms: "약관", policy: "정책", contact: "문의", licenses: "라이선스",
};
export const FEATURE_KO: Record<string, string> = {
  "review.open": "복기 열기", "replay.open": "다시보기 열기", rematch: "재대결", retry: "다시 하기", "tutorial.start": "튜토리얼 시작", "tutorial.finish": "튜토리얼 완료",
  "invite.sent": "초대 보냄", "invite.opened": "초대 링크 열림", signup: "가입", "share.share.ok": "공유 성공", "share.share.fail": "공유 실패", "share.save.ok": "이미지 저장 성공",
  "share.save.fail": "이미지 저장 실패", "share.copy.ok": "링크 복사 성공", "share.copy.fail": "링크 복사 실패", "shop.open": "상점 열기", "draw.open": "뽑기 열기",
  "profile.open": "프로필 열기", "settings.open": "설정 열기", "friends.open": "친구 열기", "quests.open": "퀘스트 열기", "achievements.open": "업적 열기",
  "game.first": "첫 경기 시작", "game.first.finish": "첫 경기 완료", "help.guide": "도움말 안내", "help.aces": "도움말 1", "help.deuces": "도움말 2", "help.threes": "도움말 3",
  "help.fours": "도움말 4", "help.fives": "도움말 5", "help.sixes": "도움말 6", "help.choice": "도움말 초이스", "help.four": "도움말 포카드", "help.full": "도움말 풀하우스",
  "help.small": "도움말 스몰 스트레이트", "help.large": "도움말 라지 스트레이트", "help.yacht": "도움말 요트", "help.bonus": "도움말 보너스",
};
const DEVICE_KO: Record<string, string> = { phone: "휴대전화", tablet: "태블릿", desktop: "PC" };
const LANG_KO: Record<string, string> = { ko: "한국어", en: "영어", ja: "일본어", zh: "중국어", other: "기타" };
const SOURCE_KO: Record<string, string> = { none: "직접·알 수 없음", other: "기타", email: "이메일", qr: "QR", friend: "친구", invite: "초대", share: "공유", google: "구글", naver: "네이버", daum: "다음", kakao: "카카오", blog: "블로그", cafe: "카페", community: "커뮤니티", band: "밴드" };
const AGE_KO: Record<string, string> = { "1": "1일 뒤", "2-6": "2~6일 뒤", "7-13": "7~13일 뒤", "14-29": "14~29일 뒤", "30+": "30일 이후" };
const SESSION_DUR_KO: Record<string, string> = { "<30s": "30초 미만", "30s-2m": "30초~2분", "2-5m": "2~5분", "5-15m": "5~15분", "15-30m": "15~30분", "30m+": "30분 이상" };
const SESSION_PAGES_KO: Record<string, string> = { "1": "1화면", "2-3": "2~3화면", "4-7": "4~7화면", "8+": "8화면 이상" };
const GAME_DUR_KO: Record<string, string> = { "<3m": "3분 미만", "3-6m": "3~6분", "6-10m": "6~10분", "10-20m": "10~20분", "20m+": "20분 이상" };
export const SCREEN_TIME_KO: Record<string, string> = { "<10s": "10초 미만", "10-30s": "10~30초", "30-60s": "30~60초", "1-3m": "1~3분", "3m+": "3분 이상" };
const AI_KO: Record<string, string> = { "0": "매우 쉬움", "1": "쉬움", "2": "보통", "3": "어려움", "4": "매우 어려움" };

export const route = (k: string) => ROUTE_KO[k] ?? k;
export const flowLabel = (k: string) => k.split(" → ").map(route).join(" → ");
const map = (c: Cat[], f: (l: string) => string): Cat[] => c.map((x) => ({ ...x, label: f(x.label) }));
const dict = (d: Record<string, string>) => (l: string) => d[l] ?? l;
export const ko = {
  route: (c: Cat[]) => map(c, route),
  feature: (c: Cat[]) => map(c, (l) => FEATURE_KO[l] ?? l),
  device: (c: Cat[]) => map(c, dict(DEVICE_KO)),
  lang: (c: Cat[]) => map(c, dict(LANG_KO)),
  source: (c: Cat[]) => map(c, dict(SOURCE_KO)),
  age: (c: Cat[]) => map(c, dict(AGE_KO)),
  sessionDur: (c: Cat[]) => map(c, dict(SESSION_DUR_KO)),
  sessionPages: (c: Cat[]) => map(c, dict(SESSION_PAGES_KO)),
  gameDur: (c: Cat[]) => map(c, dict(GAME_DUR_KO)),
  ai: (c: Cat[]) => map(c, (l) => (AI_KO[l] ? `${l} · ${AI_KO[l]}` : l)),
  country: (c: Cat[]) => {
    let dn: Intl.DisplayNames | null = null;
    try { dn = new Intl.DisplayNames(["ko"], { type: "region" }); } catch { dn = null; }
    return map(c, (l) => { try { return dn?.of(l) ?? l; } catch { return l; } });
  },
};
