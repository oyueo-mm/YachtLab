/**
 * SHARE-FIX-1: the one place that turns a canvas card into something a person can send.
 * Match-result cards (ui/ShareResult), the daily card (daily/DailyShare) and the review share card
 * (REVIEW-SHARE-1) all use it — never call navigator.share / a[download] / clipboard directly in a card.
 *
 * Rules learned from the Instagram report:
 *  - The PNG is rendered BEFORE the tap (`canvasBlob` in an effect). Rendering after the tap awaits a
 *    toBlob() first, and iOS Safari / some WebViews then reject navigator.share for missing user activation.
 *  - In-app browsers (Instagram, KakaoTalk, Facebook…) ignore `a[download]` and have no share API for files;
 *    saving there is "long-press the image", so the UI shows an <img> and never says "saved".
 *  - Native share is offered only where the browser says it can share this very PNG. A text-only share is
 *    never presented as an image share, and Instagram is never claimed as a direct target.
 */
import { t } from "../i18n";
import { inAppBrowser } from "../pwa/install";

export type ShareCaps = {
  /** Embedded browser (Instagram, KakaoTalk, Facebook…): downloads and file sharing are unreliable. */
  inApp: boolean;
  /** `a[download]` of a blob works. */
  download: boolean;
  /** navigator.share can send a PNG file (checked with the real file when available). */
  nativeFiles: boolean;
  /** Async Clipboard can write image/png. */
  clipboardImage: boolean;
};

type NavLike = Pick<Navigator, "userAgent"> & Partial<Pick<Navigator, "share" | "canShare" | "clipboard">>;

export function shareCaps(nav: NavLike = navigator, file?: File | null, hasClipboardItem = typeof ClipboardItem !== "undefined"): ShareCaps {
  const inApp = inAppBrowser(nav.userAgent) !== null;
  const probe = file ?? (typeof File === "function" ? new File([new Uint8Array(1)], "x.png", { type: "image/png" }) : null);
  let nativeFiles = false;
  try {
    nativeFiles = !inApp && typeof nav.share === "function" && typeof nav.canShare === "function" && !!probe && nav.canShare({ files: [probe] });
  } catch {
    nativeFiles = false;
  }
  return {
    inApp,
    download: !inApp,
    nativeFiles,
    clipboardImage: hasClipboardItem && typeof nav.clipboard?.write === "function",
  };
}

export function canvasBlob(canvas: HTMLCanvasElement | null): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (!canvas) return resolve(null);
    try {
      canvas.toBlob((b) => resolve(b), "image/png");
    } catch {
      resolve(null);
    }
  });
}

export type ShareOutcome = "shared" | "cancelled" | "unsupported" | "failed";

/** Call straight from the tap handler with an already-rendered blob (no await before it). */
export async function shareImage(blob: Blob, o: { filename: string; text?: string; url?: string }): Promise<ShareOutcome> {
  const file = new File([blob], o.filename, { type: "image/png" });
  if (!shareCaps(navigator, file).nativeFiles) return "unsupported";
  try {
    await navigator.share({ files: [file], ...(o.text ? { text: o.text } : {}), ...(o.url ? { url: o.url } : {}) });
    return "shared";
  } catch (e) {
    return (e as { name?: string })?.name === "AbortError" ? "cancelled" : "failed";
  }
}

export type SaveOutcome = "saved" | "manual" | "failed";

/** "saved" = a download was started; "manual" = this browser cannot, the UI must show the image to long-press. */
export function saveImage(blob: Blob, filename: string, caps: ShareCaps = shareCaps()): SaveOutcome {
  if (!caps.download) return "manual";
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return "saved";
  } catch {
    return "failed";
  }
}

export type CopyOutcome = "copied" | "unsupported" | "failed";

export async function copyImage(blob: Blob): Promise<CopyOutcome> {
  if (!shareCaps().clipboardImage) return "unsupported";
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return "copied";
  } catch {
    return "failed";
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** User-facing line for a result; `null` means say nothing (e.g. the person closed the share sheet). */
export function shareNote(kind: "share" | "save" | "copy", r: ShareOutcome | SaveOutcome | CopyOutcome): string | null {
  switch (r) {
    case "shared": return null;
    case "cancelled": return null;
    case "saved": return t("share.note.saved");
    case "copied": return t("share.note.copied");
    case "manual": return t("share.note.manual");
    case "unsupported": return t(kind === "copy" ? "share.note.noCopy" : "share.note.noShare");
    default: return t(kind === "save" ? "share.note.saveFail" : "share.note.fail");
  }
}

/** Aggregate share counters (ANALYTICS-2 features); counts only, never content. */
export function shareStatName(kind: "share" | "save" | "copy", ok: boolean) {
  return `share.${kind}.${ok ? "ok" : "fail"}` as const;
}
