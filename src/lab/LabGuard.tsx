import { useEffect, useState, type ReactNode } from "react";
import { checkLab } from "./lab-gate";

/**
 * LAB-ADMIN-1: a lab screen renders only after the Worker confirms this tab's lab token (a removed administrator
 * loses it at the next screen). Anything else shows the pointer to the admin console, never the lab.
 */
export default function LabGuard({ server, onDenied, children }: { server: string | null; onDenied: () => void; children: ReactNode }) {
  const [state, setState] = useState<"checking" | "ok" | "denied">("checking");
  useEffect(() => {
    let live = true;
    void checkLab(server).then((ok) => live && setState(ok ? "ok" : "denied"));
    return () => {
      live = false;
    };
  }, [server]);
  if (state === "ok") return <>{children}</>;
  if (state === "checking") return <p className="lab-loading" role="status">연구실 권한을 확인하는 중…</p>;
  return (
    <section className="lab-hub" aria-labelledby="lab-denied">
      <h1 id="lab-denied">관리자 전용이에요</h1>
      <p>연구실은 관리자 화면의 연구실 메뉴에서만 열 수 있어요.</p>
      <p><button type="button" className="btn" onClick={onDenied}>홈으로</button></p>
    </section>
  );
}
