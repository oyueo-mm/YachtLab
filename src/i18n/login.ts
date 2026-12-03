/** IOS-AUTH-1: sign-in guidance and failure reasons (docs/operations/IOS-COMPAT.md). Short codes in "(오류 …)" let support tell the cases apart. */
export const loginKo = {
  "login.inApp": "이 앱 안의 브라우저에서는 Google 로그인이 막혀 있어요. Safari나 Chrome 같은 기본 브라우저로 열어 로그인해 주세요. 게임은 여기서도 그대로 할 수 있어요.",
  "login.err.cancelled": "로그인을 취소했어요.",
  "login.err.state": "로그인 정보가 이어지지 않았어요. 사생활 보호 모드와 '모든 쿠키 차단'을 끄고, 로그인을 시작한 브라우저에서 10분 안에 끝내 주세요. (오류 state)",
  "login.err.verify": "Google 계정을 확인하지 못했어요. 잠시 후 다시 시도해 주세요. (오류 verify)",
  "login.err.code": "Google에서 로그인 확인 코드를 받지 못했어요. 다시 시도해 주세요. (오류 code)",
  "login.err.other": "로그인을 완료하지 못했어요. 다시 시도해 주세요.",
  "login.err.otherCoded": "로그인을 완료하지 못했어요. 다시 시도해 주세요. (오류 {reason})",
  "login.err.noState": "로그인을 시작한 화면과 달라요. 홈 화면 앱이나 다른 앱 안에서 열렸다면 Safari에서 다시 로그인해 주세요. (오류 no-state)",
  "login.err.storage": "이 브라우저가 로그인 정보를 저장하지 못했어요. 사생활 보호 모드와 저장소 차단을 끄고 다시 시도해 주세요. (오류 storage)",
  "login.err.network": "로그인 서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요. (오류 network)",
  "login.err.startStorage": "이 브라우저에서는 로그인을 시작할 수 없어요. 사생활 보호 모드나 쿠키·저장소 차단을 끄고 다시 시도해 주세요.",
  "login.ok": "로그인했어요.",
  "login.openBrowser": "기본 브라우저로 열기",
} as const;
