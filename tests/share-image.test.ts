import { describe, expect, it } from "vitest";
import { saveImage, shareCaps, shareNote, shareStatName } from "../src/share/image-share";
import { validKey, statKey } from "../src/analytics/play-stats-contract";

const IG_ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36 Instagram 320.0.0.0 Android";
const IG_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21C62 Instagram 320.0.0 (iPhone14,5)";
const CHROME_ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";
const SAFARI_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1";
const FILE_OK = { share: async () => {}, canShare: (d: ShareData) => !!d.files?.length };

describe("share capabilities (SHARE-FIX-1)", () => {
  it("in-app browsers (Instagram) never claim download or file sharing", () => {
    for (const ua of [IG_ANDROID, IG_IOS]) {
      const c = shareCaps({ userAgent: ua, ...FILE_OK }, null, true);
      expect(c).toMatchObject({ inApp: true, download: false, nativeFiles: false });
    }
  });
  it("Android Chrome and iOS Safari offer file share only when canShare accepts a PNG", () => {
    expect(shareCaps({ userAgent: CHROME_ANDROID, ...FILE_OK }, null, false)).toMatchObject({ inApp: false, download: true, nativeFiles: true, clipboardImage: false });
    expect(shareCaps({ userAgent: SAFARI_IOS, share: async () => {}, canShare: () => false }, null, false).nativeFiles).toBe(false);
    expect(shareCaps({ userAgent: SAFARI_IOS }, null, false).nativeFiles).toBe(false); // desktop-like: no share API
  });
  it("image clipboard needs ClipboardItem and clipboard.write", () => {
    const clipboard = { write: async () => {} } as unknown as Clipboard;
    expect(shareCaps({ userAgent: CHROME_ANDROID, clipboard }, null, true).clipboardImage).toBe(true);
    expect(shareCaps({ userAgent: CHROME_ANDROID, clipboard }, null, false).clipboardImage).toBe(false);
    expect(shareCaps({ userAgent: CHROME_ANDROID }, null, true).clipboardImage).toBe(false);
  });
  it("where download is impossible, save says 'manual' instead of pretending it saved", () => {
    const caps = shareCaps({ userAgent: IG_ANDROID }, null, false);
    expect(saveImage(new Blob(["x"]), "a.png", caps)).toBe("manual");
    expect(shareNote("save", "manual")).toMatch(/길게/);
    expect(shareNote("save", "saved")).toBe("이미지를 저장했어요.");
  });
  it("a closed share sheet is silent, an unsupported browser gets a fallback hint", () => {
    expect(shareNote("share", "cancelled")).toBeNull();
    expect(shareNote("share", "shared")).toBeNull();
    expect(shareNote("share", "unsupported")).toMatch(/저장/);
  });
  it("share counters are valid aggregate keys of the play-stats contract", () => {
    for (const kind of ["share", "save", "copy"] as const) for (const ok of [true, false]) {
      expect(validKey(statKey("feature", shareStatName(kind, ok), "guest"))).toBe(true);
    }
  });
});
