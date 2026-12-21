import { tr } from "../i18n/tm";
/**
 * DOMAIN-2 (B1): the one question the move ever asks. Shown only when a `#move=` link did not come from the old
 * address (a link someone sent you, or a browser that hides the referrer). Plain DOM: it runs before the app starts,
 * so it must not depend on React or the app's styles.
 */
export function askToImport(): Promise<boolean> {
  return new Promise((resolve) => {
    const root = document.createElement("div");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-labelledby", "move-ask-title");
    root.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.55);font:16px/1.5 system-ui,sans-serif";
    const card = document.createElement("div");
    card.style.cssText = "max-width:26rem;width:100%;background:#fff;color:#251c1c;border-radius:12px;padding:20px;box-shadow:0 8px 30px rgba(0,0,0,.3)";
    const title = document.createElement("h2");
    title.id = "move-ask-title";
    title.style.cssText = "margin:0 0 8px;font-size:1.15rem";
    title.textContent = tr("이전 주소의 기록을 가져올까요?");
    const text = document.createElement("p");
    text.style.cssText = "margin:0 0 16px";
    text.textContent = tr("이 링크는 옛 주소에서 바로 이동해 온 것이 아니에요. 직접 옛 주소에서 ‘새 주소로 이동’을 눌러 왔을 때만 가져오세요. 모르는 사람이 보낸 링크라면 건너뛰세요.");
    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:8px;justify-content:flex-end";
    const done = (yes: boolean) => {
      root.remove();
      resolve(yes);
    };
    const button = (label: string, primary: boolean, yes: boolean) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.style.cssText = `min-height:44px;padding:0 16px;border-radius:8px;font:inherit;cursor:pointer;border:1px solid #a92529;${primary ? "background:#a92529;color:#fff" : "background:#fff;color:#a92529"}`;
      b.addEventListener("click", () => done(yes));
      return b;
    };
    const skip = button(tr("건너뛰기"), false, false);
    row.append(skip, button(tr("가져오기"), true, true));
    card.append(title, text, row);
    root.append(card);
    document.body.append(root);
    skip.focus();
  });
}
