import { describe, expect, it } from "vitest";
import { ADMIN_ORIGIN, adminConsoleUrl } from "../src/admin/admin-url";

describe("adminConsoleUrl", () => {
  it("never points at the API host", () => {
    expect(adminConsoleUrl("https://api.yachtdicelab.app")).toBe(ADMIN_ORIGIN + "/admin/");
    expect(adminConsoleUrl("https://api.yachtdicelab.app/")).toBe(ADMIN_ORIGIN + "/admin/");
  });
  it("keeps other servers (workers.dev, local dev)", () => {
    expect(adminConsoleUrl("https://yachtlab-online.hoho96385210.workers.dev/")).toBe(ADMIN_ORIGIN + "/admin/");
    expect(adminConsoleUrl("http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787/admin/");
  });
  it("is null without a usable server", () => {
    expect(adminConsoleUrl(null)).toBeNull();
    expect(adminConsoleUrl("nope")).toBeNull();
  });
});
