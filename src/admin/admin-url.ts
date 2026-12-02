/**
 * Where the admin console lives. The console is served only on the Worker's own host (worker ADMIN_HOST, D-693,
 * D-451) and answers 404 NOT_FOUND on the public API host (api.yachtdicelab.app). The game's server address is
 * that API host since the domain move, so the console link must not be derived from it blindly.
 */
export const ADMIN_ORIGIN = "https://yachtlab-online.hoho96385210.workers.dev";
const API_HOSTS: ReadonlySet<string> = new Set(["api.yachtdicelab.app"]);

export function adminConsoleUrl(server: string | null): string | null {
  if (!server || !/^https?:\/\//.test(server)) return null;
  let origin: string;
  try {
    const u = new URL(server);
    origin = API_HOSTS.has(u.hostname.toLowerCase()) ? ADMIN_ORIGIN : u.origin;
  } catch {
    return null;
  }
  return origin + "/admin/";
}
