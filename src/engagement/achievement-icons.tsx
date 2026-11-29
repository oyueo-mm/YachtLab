import { Medal, type LucideIcon } from "lucide-react";

/**
 * Per-achievement icons. Minimal stand-in agreed with the achievements track (2026-11-29): that track
 * owns this file and replaces it with the real icon set; the profile only imports `achievementIcon`.
 */
export function achievementIcon(_id: string): LucideIcon {
  return Medal;
}
