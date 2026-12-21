import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM module
import { parseFeed } from "../scripts/marketing/youtube-stats.mjs";

const xml = `<feed><entry><yt:videoId>abc123</yt:videoId><title>A &amp; B</title><published>2026-12-17T13:05:00+00:00</published>
<media:group><media:community><media:starRating count="2" average="5.00"/><media:statistics views="238"/></media:community></media:group></entry>
<entry><yt:videoId>def456</yt:videoId><title>C</title><published>2026-12-17T13:06:00+00:00</published><media:statistics views="21"/></entry></feed>`;

describe("youtube-stats parseFeed", () => {
  it("reads id, title, views and likes per entry", () => {
    expect(parseFeed(xml)).toEqual([
      { videoId: "abc123", title: "A & B", published: "2026-12-17T13:05:00+00:00", views: 238, likes: 2 },
      { videoId: "def456", title: "C", published: "2026-12-17T13:06:00+00:00", views: 21, likes: 0 },
    ]);
  });
  it("returns an empty list for a feed without entries", () => {
    expect(parseFeed("<feed></feed>")).toEqual([]);
  });
});
