# PROMO-PACKAGE-1 · 실제 홍보 소재와 채널별 게시 패키지

2026-12-15 · GROWTH-EXECUTION-1 §5·§6 · 기반: MARKETING-1 계획, [캠페인 등록부](../../analytics/CAMPAIGN-REGISTRY.md), [GROWTH-EXPERIMENTS-1](../GROWTH-EXPERIMENTS-1.md)

**외부 게시·계정 개설·직접 연락·유료 홍보는 하지 않았다.** 아래는 게시 직전까지 준비한 소재와 문안이고, 게시는 OWNER 승인 뒤에만 한다([OWNER-APPROVAL](OWNER-APPROVAL.md)).

> **v1 보존 안내(12-15)**: 이 문서의 영상·이미지는 v1이다. OWNER 품질 불만으로 게시 승인이 아니며 `/mnt/project-files/promo-1/v1-archive/`에 보존한다. 재제작은 별도 작업이 맡고 이 도구는 실제 화면 확보에 계속 쓸 수 있다.

## 1. 소재 원칙
- **모든 영상·이미지는 실제 게임 화면을 자동 녹화한 것**이다(운영과 같은 코드, 시드 고정). AI가 만든 화면·합성 화면·가짜 후기는 쓰지 않는다. 자막 띠와 마지막 주소 카드만 덧붙였고, 게임 화면 자체는 줄여서 넣었을 뿐 가공하지 않았다.
- 오프라인(혼자·AI) 모드에서 녹화했고 계정·서버·재화·광고 없이 돈다. 천국·지옥 보드판과 천사·악마 주사위는 로컬 장착 상태(`own-look`)로 보여 줬으며 구매·뽑기 화면은 쓰지 않았다(확률형 소재는 법률 확인 전 보류, MARKETING-1 §1).
- 시드 고정 장면(첫 굴림 요트)은 **재현 가능한 연출 장면**이며 평균적인 플레이가 아니다. 문안에 "평균"·"보장" 표현을 쓰지 않는다. AI 대전 클립은 실제 AI(어려움)와의 진행이고 승패를 주장하지 않는다.
- 소재는 비공개 저장소가 아닌 프로젝트 파일 폴더에 두었다(`/mnt/project-files/promo-1/`). 용량이 커서 저장소에 넣지 않는다.

## 2. 소재 목록(`/mnt/project-files/promo-1/`)
| 파일 | 규격 | 길이 | 내용 | 소재 코드 |
|---|---|---|---|---|
| shorts/short-10s-yacht-heaven.mp4 | 1080×1920 | 10초 | 천국 보드판·천사 주사위로 요트 달성 | k003 |
| shorts/short-15s-heaven-vs-hell.mp4 | 1080×1920 | 15초 | 천국 → 지옥, 같은 요트 | k008 |
| shorts/short-30s-highlights.mp4 | 1080×1920 | 30초 | AI 대전 → 기본 요트 → 보드판 4종 | k007 |
| video/yacht-heaven-9x16.mp4 · yacht-hell-9x16.mp4 · yacht-classic-9x16.mp4 | 1080×1920 | 약 10초 | 자막 없는 원본 녹화 | k003~k005 |
| video/ai-challenge-9x16.mp4 | 1080×1920 | 약 33초 | 홈 → AI 대전 설정 → 실제 AI와 3턴 | k006 |
| video/board-*.mp4 | 1080×1920 | 5~6초 | 보드판 Lv.3 굴림(천국·지옥·심해·화산·벚꽃·대리석) | k007 |
| video/yacht-heaven-16x9.mp4 | 1920×1080 | 약 10초 | PC 가로(GeekNews·Reddit·itch.io용) | k009·k011 |
| images/ | 1080×1920, 1080×1350, 1920×1080 | - | 홈·AI 대전 설정·요트 장면(천국·지옥·기본)·보드판 6종 스틸 | - |
| images/thumb-heaven-*.png | 1280×720, 1200×630 | - | 썸네일(실제 화면 위 제목 띠만 추가) | - |

원본 녹화는 자막 없이 보존한다. 플랫폼별 자막·음원은 게시 직전에 OWNER 계정에서 얹을 수 있다. **소리는 게임이 실제로 내는 합성 효과음과 BGM을 그대로 녹음해 넣었다**(CDP로 Web Audio 출력을 탭해 MediaRecorder로 녹음, `cast.mjs`). 외부 음원·샘플·내레이션이 없어 저작권 문제가 없다([LICENSES](../../audio/LICENSES.md)). 귀로 듣는 품질 판단은 OWNER 몫이고 에이전트는 신호가 있고 영상과 맞물리는지(파형·시점)만 확인했다.

## 3. 다시 만드는 법
```
npm ci && npx vite --host 127.0.0.1 --port 5173 &          # 개발 서버
node scripts/promo/record-clips.mjs --out /mnt/project-files/promo-1 [클립명 ...]   # 실제 화면 녹화
node scripts/promo/compose.mjs --dir /mnt/project-files/promo-1                      # 10·15·30초 숏폼
node scripts/promo/record-images.mjs --out /mnt/project-files/promo-1                # 홈·설정 스크린샷(요트·보드판 스틸·썸네일은 compose.mjs가 녹화본에서 추출)
```
- Playwright의 자체 ffmpeg가 없는 환경에서도 돌도록 CDP screencast → 시스템 ffmpeg 인코딩을 쓴다(`scripts/promo/cast.mjs`). 한글 자막 글꼴은 `PROMO_FONT`로 지정한다(기본 WenQuanYi Zen Hei).
- 소프트웨어 렌더러(GPU 없음)로 녹화하므로 WebGL 보드판은 실제 기기보다 프레임이 거칠 수 있다. **실기기 화질은 확인하지 않았다**(VERIFY-SPLIT: 주관 품질은 OWNER 판단).

## 4. 문서
- [CHANNEL-PACKAGES](CHANNEL-PACKAGES.md): 채널별 최신 조건·적합성·비용·준비 상태·게시 문안·UTM 링크
- [COPY](COPY.md): 한국어·영어 소개문, 플랫폼별 게시 문안, 해시태그
- [AUTOMATION](AUTOMATION.md): 계정 개설·게시 자동화 공식 수단 조사
- [FINAL-REVIEW](FINAL-REVIEW.md): 게시 전 한 번에 확인할 소재·문안·대상
- [OWNER-APPROVAL](OWNER-APPROVAL.md): OWNER가 한 번에 결정할 항목

## 5. 검증 수준
- 확인: 녹화 11개·숏폼 3편·스틸을 프레임으로 직접 대조(요트 팝업 '요트! +50', 보드판 렌더, 한글 자막). 첫 프레임의 로딩 장면은 잘라냈다.
- 한계: 소프트웨어 렌더러 녹화(실기기 프레임·화질 미확인), 플랫폼 업로드 규격은 공식 확인한 것만 [확인]으로 표시(CHANNEL-PACKAGES). 시드 고정 첫 굴림 요트 장면은 연출용이며 평균 플레이가 아니다.
