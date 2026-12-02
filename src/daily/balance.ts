import { session } from "../identity/account-client";
import { economy } from "../identity/economy-client";

/**
 * Reads the account's ledger snapshot and announces it on the "yachtlab-economy" event the top bar already listens to
 * (the same path as a purchase or a match reward), so the balance counts up to the server's value. Read only: it never
 * asks for a grant. Dropped when the signed-in account changed meanwhile.
 */
export function publishBalance(server: string) {
  const account = session();
  if (!account) return;
  void economy(server)
    .then((snapshot) => {
      if (account === session()) window.dispatchEvent(new CustomEvent("yachtlab-economy", { detail: { account, server, snapshot } }));
    })
    .catch(() => undefined);
}
