import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { deleteReplay13, listReplays13 } from "../rules/replay13-storage";
import { total13 } from "../rules/yahtzee13";
import type { Replay13 } from "../rules/replay13";
import { listRecords13 } from "../rules/records13";
import { tr } from "../i18n/tm";

const Replay13Viewer = lazy(() => import("../Replay13Viewer"));

/**
 * 내 기록의 "13칸 기보": 이 기기에 저장된 13칸(YachtLab-13-v1) 기보. 12칸 전적·통계와 섞지 않고 목록과 복기만 둔다.
 * 온라인 13칸 전적(승·패·무)도 여기에만 보인다. 둘 다 없으면 아무것도 그리지 않는다.
 */
export function Replays13Section() {
  const [rows, setRows] = useState<Replay13[]>([]);
  const [open, setOpen] = useState<Replay13 | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => { listReplays13().then((r) => { setRows(r); setFailed(false); }).catch(() => setFailed(true)); }, []);
  useEffect(() => { if (typeof indexedDB !== "undefined") reload(); }, [reload]);
  const [online] = useState(listRecords13);
  if (!rows.length && !online.length && !failed) return null;
  const count = (outcome: "win" | "loss" | "draw") => online.filter((r) => r.outcome === outcome).length;
  return (
    <>
    {online.length > 0 && (
      <section className="replays13" aria-label={tr("13칸 온라인 전적")}>
        <h2>{tr("13칸 온라인 전적")}</h2>
        <p className="small-note">{count("win")}{tr("승")} {count("loss")}{tr("패")} {count("draw") ? tr(" {draws}무", { draws: count("draw") }) : ""}</p>
        <ul className="replays13-list">
          {online.slice(0, 20).map((r) => (
            <li key={r.matchId}>
              <span><strong>{r.outcome === "win" ? tr("승리") : r.outcome === "loss" ? tr("패배") : tr("무승부")}</strong> <span>{r.players.map((p) => p.name + " " + p.total).join(" : ")} · {new Date(r.endedAt).toLocaleDateString()}</span></span>
            </li>
          ))}
        </ul>
      </section>
    )}
    {(rows.length > 0 || failed) && <section className="replays13" aria-label={tr("13칸 기보")}>
      <h2>{tr("13칸 기보")}</h2>
      {failed && <p role="status" className="small-note">{tr("기보를 불러오지 못했어요.")}</p>}
      <ul className="replays13-list">
        {rows.map((r) => (
          <li key={r.metadata.id}>
            <button type="button" className="secondary" onClick={() => setOpen(r)}>
              <strong>{r.metadata.name}</strong>
              <span>{r.finalState.cards.map((c, i) => r.metadata.players[i] + " " + total13(c)).join(" : ")} · {new Date(r.metadata.createdAt).toLocaleDateString()}</span>
            </button>
            <button type="button" className="icon-button" aria-label={tr("기록 삭제 ") + r.metadata.name} onClick={() => { void deleteReplay13(r.metadata.id).then(reload); }}><Trash2 size={16} /></button>
          </li>
        ))}
      </ul>
      {open && <Suspense fallback={null}><Replay13Viewer replay={open} onClose={() => setOpen(null)} /></Suspense>}
    </section>}
    </>
  );
}
