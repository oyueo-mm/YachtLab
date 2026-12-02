// Shared loader for the MULTI-REVIEW-1 experiments: DP table + the product's WASM-built DP Expert PMF bank.
import { readFileSync } from "node:fs";
import { setDPTable } from "../../src/dp";
import { bankFromWasm, buildBankWasm } from "../../src/research-v6/wasm-pmf";
import { loadDPTable } from "../research-v5/load-dp";
import type { PolicyPmfBank } from "../../src/research-v5/policy-pmf";

export async function loadBank(): Promise<{ bank: PolicyPmfBank; buildMs: number; bytes: number }> {
  const table = loadDPTable();
  setDPTable(table.buffer as ArrayBuffer);
  const wasm = readFileSync(new URL("../../training/v6-wasm/pmf.wasm", import.meta.url));
  const t0 = performance.now();
  const built = await buildBankWasm(wasm, table, { f32: true });
  const bank = bankFromWasm(built);
  return { bank, buildMs: performance.now() - t0, bytes: built.floats * 4 };
}
