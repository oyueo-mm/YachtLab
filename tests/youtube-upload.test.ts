import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error plain ESM module
import * as y from "../scripts/marketing/youtube-upload.mjs";

const manifest = () => JSON.parse(readFileSync(y.MANIFEST, "utf8"));

describe("youtube upload manifest", () => {
  it("is valid apart from the video files, which live outside the repository", () => {
    const bad = y.validateManifest(manifest(), undefined, () => true);
    expect(bad).toEqual([]);
  });

  it("flags unregistered codes, long titles and missing files", () => {
    const m = manifest();
    m.videos[0].k = "k999";
    m.videos[1].title = "x".repeat(101);
    const bad = y.validateManifest(m, undefined, (f: string) => !f.includes("daily")).join("\n");
    expect(bad).toContain("k999 is not in CAMPAIGN-REGISTRY");
    expect(bad).toContain("title must be 1..100");
    expect(bad).toContain("file missing");
  });

  it("links every description to the counted /go path of its creative", () => {
    for (const v of manifest().videos) expect(y.buildDescription(v)).toContain(`https://yachtdicelab.app/go/${v.channel ?? "youtube-shorts"}/${v.k}/`);
  });

  it("does not claim 'no sign-up' for videos whose feature needs a login", () => {
    for (const v of manifest().videos) {
      const d = y.buildDescription(v);
      if (v.lang === "en") continue;
      if (["crane", "daily"].includes(v.id)) expect(d).not.toContain("가입 없이");
      else expect(d).toContain("가입 없이");
    }
  });

  it("sends English videos through the English go-path of the same creative", () => {
    for (const v of manifest().videos.filter((x: { lang: string }) => x.lang === "en")) {
      expect(v.channel).toBe("youtube-shorts-en");
      expect(y.buildDescription(v)).toContain(`https://yachtdicelab.app/go/youtube-shorts-en/${v.k}/`);
    }
  });

  it("builds a public, not-made-for-kids resource in the gaming category", () => {
    const r = y.buildResource(manifest().videos[0]);
    expect(r.status).toMatchObject({ privacyStatus: "public", selfDeclaredMadeForKids: false });
    expect(r.snippet.categoryId).toBe("20");
  });

  it("makes a PKCE pair whose challenge is the S256 of the verifier", async () => {
    const { createHash } = await import("node:crypto");
    const { verifier, challenge } = y.pkcePair();
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
  });
});
