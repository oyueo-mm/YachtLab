import { api } from "../identity/account-client";

/**
 * FEEDBACK-1 shared engagement helpers. 제안 및 건의 (`#suggestions`) lives in SuggestionsPage.tsx (NEXT-2 FEEDBACK);
 * the 보관함 (`#mailbox`) lives in MailboxPage.tsx (UI-3).
 *
 * Stored-XSS rule (SEC-1): every user or admin text is rendered as a React TEXT node. There is no raw-HTML
 * injection anywhere, no Markdown, and links in posts are shown as plain text (never anchors).
 */

/** Member report (used from profiles / match results by the shell owner). */
export async function reportMember(server: string, targetId: string, reason: string, detail: string, matchId?: string) {
  return api<{ id: string }>(server, "/api/reports", { body: { targetType: "user", targetId, reason, detail, matchId } });
}
