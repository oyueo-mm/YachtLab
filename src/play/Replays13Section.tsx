import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { deleteReplay13, listReplays13 } from "../rules/replay13-storage";
import { total13 } from "../rules/yahtzee13";
import type { Replay13 } from "../rules/replay13";
import { tr } from "../i18n/tm";

const Replay13Viewer = lazy(() => import("../Replay13Viewer"));

/**
 * 내 기록의 "13칸 기보": 이 기기에 저장된 13칸(YachtLab-13-v1) 기보. 12칸 전적·통계와 섞지 않고 목록과 복기만 둔다.
 * 저장된 기보가 없으면 아무것도 그리지 않는다.
 */
export function Replays13Section() {
  const [rows, setRows] = useState<Replay13[]>([]);
  const [open, setOpen] = useState<Replay13 | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => { listReplays13().then((r) => { setRows(r); setFailed(false); }).catch(() => setFailed(true)); }, []);
  useEffect(() => { if (typeof indexedDB !== "undefined") reload(); }, [reload]);
  if (!rows.length && !failed) return null;
  return (
    <section className="replays13" aria-label={tr("13칸 기보")}>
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
    </section>
  );
}
