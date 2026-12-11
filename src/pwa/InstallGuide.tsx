import { useState } from "react";
import { Check, Copy, Download, ExternalLink } from "lucide-react";
import { Sheet } from "../ui/kit";
import { appUrl, externalOpenUrl, requestInstall, setInstallGuide, useInstallGuideOpen, useInstallState, type InstallState } from "./install";
import "./install.css";

const IN_APP_NAME = { kakao: "카카오톡", line: "LINE", naver: "네이버 앱", meta: "인스타그램·페이스북", other: "이 앱" } as const;

function Steps({ items }: { items: React.ReactNode[] }) {
  return <ol className="install-steps">{items.map((item, i) => <li key={i}>{item}</li>)}</ol>;
}

export function CopyLink({ url = appUrl() }: { url?: string } = {}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Older embedded browsers: a selected input still lets the player copy by hand.
      const input = document.createElement("input");
      input.value = url;
      document.body.append(input);
      input.select();
      try { document.execCommand("copy"); } catch { /* nothing more to try */ }
      input.remove();
    }
    setCopied(true);
  };
  return <button type="button" className="secondary" onClick={() => void copy()}>
    {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
    {copied ? "링크를 복사했어요" : "링크 복사"}
  </button>;
}

function GuideBody({ state }: { state: InstallState }) {
  switch (state.path) {
    case "prompt":
      return <>
        <p>버튼을 누르면 브라우저의 설치 창이 열려요.</p>
        <button type="button" className="primary install-guide-action" onClick={() => { setInstallGuide(false); requestInstall(); }}>
          <Download size={16} aria-hidden="true" /> 설치하기
        </button>
      </>;
    case "ios-safari":
      return <Steps items={[
        <>화면 아래(아이패드는 위)의 <b>공유</b> 버튼을 누르세요.</>,
        <>목록에서 <b>홈 화면에 추가</b>를 고르세요. 보이지 않으면 목록을 위로 밀어 보세요.</>,
        <>오른쪽 위의 <b>추가</b>를 누르면 홈 화면에 아이콘이 생겨요.</>,
      ]} />;
    case "ios-other":
      return <>
        <Steps items={[
          <>주소창 옆이나 메뉴의 <b>공유</b> 버튼을 누르세요.</>,
          <><b>홈 화면에 추가</b>를 고르세요 (iOS 16.4 이상).</>,
          <>메뉴에 없으면 링크를 복사해 <b>Safari</b>에서 열고 같은 방법으로 추가하세요.</>,
        ]} />
        <CopyLink />
      </>;
    case "in-app": {
      const open = externalOpenUrl(state.inApp, state.platform);
      const name = IN_APP_NAME[state.inApp ?? "other"];
      return <>
        <p>{name} 안의 브라우저에서는 앱을 설치할 수 없어요. {state.platform === "ios" ? "Safari" : "Chrome이나 삼성 인터넷"} 같은 브라우저에서 열어 주세요.</p>
        <Steps items={[
          <>오른쪽 위나 아래의 메뉴(⋯ 또는 ⋮)에서 <b>{state.platform === "ios" ? "Safari로 열기" : "다른 브라우저로 열기"}</b>를 고르세요.</>,
          <>열린 브라우저에서 메뉴의 <b>설정 → 앱 설치</b>를 다시 누르세요.</>,
        ]} />
        <div className="install-guide-buttons">
          {open && <a className="primary button-link" href={open}><ExternalLink size={16} aria-hidden="true" /> 브라우저로 열기</a>}
          <CopyLink />
        </div>
      </>;
    }
    case "android-menu":
      return <Steps items={[
        <>브라우저의 메뉴(⋮ 또는 ≡)를 여세요.</>,
        <><b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 고르세요. 삼성 인터넷은 <b>현재 페이지 추가 → 홈 화면</b>이에요.</>,
        <>이미 설치했다면 메뉴의 <b>앱에서 열기</b>로 바로 실행할 수 있어요.</>,
      ]} />;
    case "mac-safari":
      return <Steps items={[<>메뉴 막대의 <b>파일 → Dock에 추가</b>를 고르세요.</>]} />;
    default:
      return <p>{state.installed ? "이미 앱으로 실행 중이에요." : "이 브라우저는 앱 설치를 지원하지 않아요. Chrome, Edge, Safari에서 열어 주세요."}</p>;
  }
}

/** One install guide for the whole app (rendered once in App). */
export function InstallGuide() {
  const open = useInstallGuideOpen();
  const state = useInstallState();
  return (
    <Sheet open={open} onClose={() => setInstallGuide(false)} title="앱 설치" className="install-guide">
      <div className="install-guide-body">
        <p className="install-guide-lead">홈 화면에서 바로 열고, 인터넷이 없어도 AI·로컬 대전을 할 수 있어요.</p>
        <GuideBody state={state} />
      </div>
    </Sheet>
  );
}

/** True when an "앱 설치" button should be offered (not installed, and the browser has an install path). */
export function useInstallOffer(): boolean {
  const state = useInstallState();
  return !state.installed && state.path !== "none";
}
