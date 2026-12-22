import { localeTag } from "../i18n/locale";
import { useCallback, useEffect, useState } from "react";
import { api, AccountError, session, signInAvailable, startSignInOrGuide } from "../identity/account-client";
import "./engagement.css";
import "./suggestions.css";
import { MODES, PAGES, REPRO_LABEL, cleanErrorCode, collectRepro, type Repro } from "./repro";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * FEEDBACK-1 서비스 제안 (`#suggestions`). Moved out of EngagementPages.tsx (NEXT-2 FEEDBACK, ADMIN-2 plan §6:
 * this file belongs to the FEEDBACK track, MailboxPage stays in EngagementPages.tsx).
 *
 * Stored-XSS rule (SEC-1): every user or admin text is rendered as a React TEXT node. There is no raw-HTML
 * injection anywhere, no Markdown, and links in posts are shown as plain text (never anchors).
 */
const CATEGORY = live(() => ({ feature: tr("신규 기능 제안"), uiux: tr("UI/UX 개선"), bug: tr("버그 제보"), item: tr("상품·연출 제안"), mode: "게임 규칙·모드 제안", etc: tr("기타 건의"), security: tr("보안 취약점 제보(비공개)"), privacy: tr("개인정보·민감 문의(비공개)") } as const));
const STATUS = live(() => ({ received: tr("접수"), reviewing: tr("검토 중"), adopted: tr("채택"), in_progress: tr("개발 중"), done: tr("반영 완료"), on_hold: tr("보류"), declined: tr("미채택") } as const));
type Cat = keyof typeof CATEGORY;
type Suggestion = { id: string; category: Cat; title: string; body?: string; status: keyof typeof STATUS; votes: number; voted?: boolean; mine?: boolean; author: string; private: boolean; createdAt: number; answer: string | null; answeredAt: number | null; credit?: boolean; repro?: Repro };
const date = (t: number | null) => (t ? new Date(t).toLocaleDateString(localeTag()) : "");

function useSignIn(server: string | null) {
  const [can, setCan] = useState(false);
  useEffect(() => void signInAvailable(server).then(setCan), [server]);
  return can && server ? () => void startSignInOrGuide(server) : null;
}

export function SuggestionsPage({ server }: { server: string | null }) {
  const [q, setQ] = useState({ q: "", category: "", status: "", sort: "latest", mine: false, page: 0 });
  const [text, setText] = useState("");
  const [data, setData] = useState<{ total: number; pageSize: number; items: Suggestion[] } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [guest, setGuest] = useState(false);
  const [error, setError] = useState("");
  const signIn = useSignIn(server);
  const load = useCallback(async () => {
    if (!server) return;
    const qs = new URLSearchParams({ q: q.q, category: q.category, status: q.status, sort: q.sort, page: String(q.page), ...(q.mine ? { mine: "1" } : {}) });
    try {
      setData(await api(server, "/api/suggestions?" + qs));
      setError("");
    } catch (e) {
      setError((e as AccountError).message);
    }
  }, [server, q]);
  useEffect(() => void load(), [load]);
  if (!server) return <section className="eng sg"><h1>{tr("제안 및 건의")}</h1><p>{tr("온라인 서버가 준비되면 열려요.")}</p></section>;
  if (guest) return <GuestBugForm server={server} done={() => setGuest(false)} />;
  if (open) return <SuggestionDetail server={server} id={open} back={() => { setOpen(null); void load(); }} />;
  if (writing) return <SuggestionForm server={server} done={(id) => { setWriting(false); if (id) setOpen(id); else void load(); }} />;
  return (
    <section className="eng sg">
      <header className="eng-head sg-head">
        <div>
          <h1>{tr("제안 및 건의")}</h1>
          <p>{tr("YachtDiceLab을 함께 만들어 주세요. 운영진이 검토해 답변하고, 유용한 제안은 채택해 감사 보상을 드릴 수 있어요(작성만으로는 보상이 없어요).")}</p>
        </div>
        <div className="sg-actions">
          {session() ? <button className="eng-btn primary" onClick={() => setWriting(true)}>{tr("제안 쓰기")}</button> : signIn && <button className="eng-btn primary" onClick={signIn}>{tr("로그인하고 제안하기")}</button>}
          {!session() && <button className="eng-btn" onClick={() => setGuest(true)}>{tr("로그인 없이 버그 제보")}</button>}
        </div>
      </header>
      <form className="eng-filters" onSubmit={(e) => { e.preventDefault(); setQ({ ...q, q: text.trim(), page: 0 }); }}>
        <input aria-label={tr("검색")} placeholder={tr("제목·내용 검색")} value={text} maxLength={40} onChange={(e) => setText(e.target.value)} />
        <select aria-label={tr("분류")} value={q.category} onChange={(e) => setQ({ ...q, category: e.target.value, page: 0 })}><option value="">{tr("전체 분류")}</option>{Object.entries(CATEGORY).filter(([k]) => k !== "security" && k !== "privacy").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label={tr("상태")} value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value, page: 0 })}><option value="">{tr("전체 상태")}</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <div className="eng-seg" role="radiogroup" aria-label={tr("정렬")}>
          <button type="button" role="radio" aria-checked={q.sort === "latest"} onClick={() => setQ({ ...q, sort: "latest", page: 0 })}>{tr("최신순")}</button>
          <button type="button" role="radio" aria-checked={q.sort === "top"} onClick={() => setQ({ ...q, sort: "top", page: 0 })}>{tr("추천순")}</button>
        </div>
        {session() && <label className="eng-check"><input type="checkbox" checked={q.mine} onChange={(e) => setQ({ ...q, mine: e.target.checked, page: 0 })} />{tr("내 제안")}</label>}
        <button className="eng-btn">{tr("검색")}</button>
      </form>
      {error && <p className="eng-error" role="alert">{error}</p>}
      <ul className="eng-list sg-list">
        {data?.items.map((s) => (
          <li key={s.id}>
            <button className="eng-item" onClick={() => setOpen(s.id)}>
              <span className={"eng-status s-" + s.status}>{STATUS[s.status]}</span>
              <strong>{s.title}</strong>
              <span className="eng-meta">{CATEGORY[s.category]} · {s.author} · {date(s.createdAt)}{s.private ? tr(" · 비공개") : ""}{s.answer ? tr(" · 답변 있음") : ""}</span>
              <span className="eng-votes" aria-label={tr("추천 {votes}", { votes: s.votes })}>▲ {s.votes}</span>
            </button>
          </li>
        ))}
      </ul>
      {data && !data.items.length && <p className="eng-muted">{tr("아직 제안이 없어요.")}</p>}
      {data && data.total > data.pageSize && (
        <nav className="eng-pager" aria-label={tr("페이지")}>
          <button className="eng-btn" disabled={q.page === 0} onClick={() => setQ({ ...q, page: q.page - 1 })}>{tr("이전")}</button>
          <span>{q.page + 1} / {Math.ceil(data.total / data.pageSize)}</span>
          <button className="eng-btn" disabled={(q.page + 1) * data.pageSize >= data.total} onClick={() => setQ({ ...q, page: q.page + 1 })}>{tr("다음")}</button>
        </nav>
      )}
      <Contributors server={server} />
    </section>
  );
}

function Contributors({ server }: { server: string }) {
  const [list, setList] = useState<{ id: string; title: string; nickname: string }[]>([]);
  useEffect(() => void api<{ contributors: typeof list }>(server, "/api/suggestions/contributors").then((r) => setList(r.contributors)).catch(() => undefined), [server]);
  if (!list.length) return null;
  return <aside className="eng-credits"><h2>{tr("업데이트 기여자")}</h2><ul>{list.map((c) => <li key={c.id}>{c.nickname} — {c.title}</li>)}</ul></aside>;
}

function SuggestionForm({ server, done }: { server: string; done: (id: string | null) => void }) {
  const [f, setF] = useState({ category: "feature" as Cat, title: "", body: "" });
  const [repro, setRepro] = useState<Repro | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const priv = f.category === "security" || f.category === "privacy";
  return (
    <section className="eng sg">
      <h1>{tr("제안 쓰기")}</h1>
      <form className={"eng-form sg-form" + (f.category === "bug" ? "" : " sg-solo")} onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try { done((await api<{ id: string }>(server, "/api/suggestions", { body: { ...f, ...(f.category === "bug" && repro ? { repro } : {}) } })).id); } catch (err) { setError((err as AccountError).message); } finally { setBusy(false); }
      }}>
        <div className="sg-fields">
        <label>{tr("분류")}<select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as Cat })}>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {priv && <p className="eng-note">{tr("이 분류는 비공개로 접수돼요. 작성자와 운영진만 볼 수 있어요. 비밀번호·인증 코드 같은 비밀 정보는 적지 마세요.")}</p>}
        <label>{tr("제목")}<input required minLength={4} maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label>{tr("내용")}<textarea required minLength={10} maxLength={4000} rows={8} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
        <p className="eng-muted">{tr("글자만 저장돼요(HTML·서식 없음). 링크는 3개까지, 누를 수 없는 글자로 표시돼요. 스크린샷 첨부는 안전한 저장소가 정해질 때까지 준비 중이에요. 하루 5개까지 쓸 수 있어요.")}</p>
        </div>
        {f.category === "bug" && <ReproBox onChange={setRepro} />}
        {error && <p className="eng-error sg-wide" role="alert">{error}</p>}
        <div className="eng-row sg-wide"><button type="button" className="eng-btn" onClick={() => done(null)}>{tr("취소")}</button><button className="eng-btn primary" disabled={busy}>{tr("등록")}</button></div>
      </form>
    </section>
  );
}

function SuggestionDetail({ server, id, back }: { server: string; id: string; back: () => void }) {
  const [s, setS] = useState<Suggestion | null>(null);
  const [msg, setMsg] = useState("");
  const load = useCallback(() => api<{ suggestion: Suggestion }>(server, `/api/suggestions/${id}`).then((r) => setS(r.suggestion)).catch((e) => setMsg((e as Error).message)), [server, id]);
  useEffect(() => void load(), [load]);
  const act = async (path: string, body: unknown, ok: string) => {
    try { await api(server, path, { body }); setMsg(ok); void load(); } catch (e) { setMsg((e as Error).message); }
  };
  return (
    <section className="eng sg">
      <button className="eng-btn" onClick={back}>{tr("← 목록")}</button>
      {s && (
        <article className="eng-detail">
          <span className={"eng-status s-" + s.status}>{STATUS[s.status]}</span>
          <h1>{s.title}</h1>
          <p className="eng-meta">{CATEGORY[s.category]} · {s.author} · {date(s.createdAt)}{s.private ? tr(" · 비공개") : ""}</p>
          <p className="eng-body">{s.body}</p>
          {s.repro && <ReproList repro={s.repro} title={tr("첨부한 재현 정보(작성자와 운영진만 보여요)")} />}
          {s.answer && <div className="eng-answer"><b>{tr("운영진 답변")}</b> <span className="eng-muted">{date(s.answeredAt)}</span><p className="eng-body">{s.answer}</p></div>}
          {session() && !s.private && (
            <div className="eng-row">
              {!s.mine && <button className="eng-btn" aria-pressed={!!s.voted} onClick={() => void act(`/api/suggestions/${id}/vote`, { on: !s.voted }, s.voted ? tr("추천을 취소했어요.") : tr("추천했어요."))}>{s.voted ? tr("추천 취소") : tr("추천")} · {s.votes}</button>}
              {!s.mine && <button className="eng-btn" onClick={() => void act(`/api/suggestions/${id}/report`, { reason: "inappropriate" }, tr("신고가 접수됐어요."))}>{tr("부적절한 글 신고")}</button>}
              {s.mine && ["adopted", "in_progress", "done"].includes(s.status) && <label className="eng-check"><input type="checkbox" checked={!!s.credit} onChange={(e) => void act(`/api/suggestions/${id}/credit`, { credit: e.target.checked }, tr("기여자 표시 설정을 바꿨어요."))} />{tr("업데이트 기여자로 닉네임 표시에 동의")}</label>}
            </div>
          )}
          {msg && <p className="eng-note" role="status">{msg}</p>}
        </article>
      )}
    </section>
  );
}

/* ---------------------------------------------------------- 재현 정보 (§7.5) ---------------------------------------------------------- */

function ReproList({ repro, title }: { repro: Repro; title: string }) {
  const rows = (Object.keys(REPRO_LABEL) as (keyof Repro)[]).filter((k) => repro[k]);
  if (!rows.length) return null;
  return (
    <div className="sg-repro-list">
      <b>{title}</b>
      <dl>{rows.map((k) => <div key={k}><dt>{REPRO_LABEL[k]}</dt><dd>{k === "page" ? PAGES.find(([v]) => v === repro.page)?.[1] ?? repro.page : k === "mode" ? MODES.find(([v]) => v === repro.mode)?.[1] ?? repro.mode : repro[k]}</dd></div>)}</dl>
    </div>
  );
}

/** Opt-in reproduction info: nothing is attached until the box is ticked; the preview is exactly what is sent. */
function ReproBox({ onChange }: { onChange: (r: Repro | null) => void }) {
  const [on, setOn] = useState(false);
  const [page, setPage] = useState("");
  const [mode, setMode] = useState("");
  const [code, setCode] = useState("");
  const [auto] = useState(() => collectRepro());
  const error = /^[A-Z][A-Z0-9_]{1,39}$/.test(code) ? code : "";
  const repro: Repro = { ...auto, ...(page ? { page } : {}), ...(mode ? { mode } : {}), ...(error ? { error } : {}) };
  const key = JSON.stringify(on ? repro : null);
  useEffect(() => onChange(on ? repro : null), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <fieldset className="sg-repro">
      <legend>{tr("재현 정보")}</legend>
      <label className="eng-check"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />{tr("문제 해결을 위해 아래 기기·화면 정보를 함께 보낼게요")}</label>
      {on && <>
        <div className="sg-repro-pick">
          <label>{tr("문제가 생긴 화면")}<select value={page} onChange={(e) => setPage(e.target.value)}>{PAGES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          <label>{tr("게임 모드")}<select value={mode} onChange={(e) => setMode(e.target.value)}>{MODES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          <label>{tr("오류 코드(화면에 보였다면)")}<input value={code} maxLength={40} placeholder={tr("예: ROOM_NOT_FOUND")} onChange={(e) => setCode(cleanErrorCode(e.target.value))} /></label>
        </div>
        <ReproList repro={repro} title={tr("보내는 정보 미리보기")} />
        <p className="eng-muted">{tr("주소(URL)·로그인 정보·이메일·기기 고유번호는 보내지 않아요. 브라우저와 운영체제는 이름과 큰 버전 번호만 보내요.")}</p>
      </>}
    </fieldset>
  );
}

/* ------------------------------------------------------- 비회원 버그 제보 (§7.4, D-353) ------------------------------------------------------- */

function GuestBugForm({ server, done }: { server: string; done: () => void }) {
  const [f, setF] = useState({ title: "", body: "" });
  const [repro, setRepro] = useState<Repro | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  if (sent) return (
    <section className="eng sg">
      <h1>{tr("버그 제보가 접수됐어요")}</h1>
      <p className="eng-note" role="status">{tr("접수 번호")} {sent.slice(3, 11).toUpperCase()}{tr(". 비회원 제보는 운영진만 볼 수 있고, 답변은 따로 보내 드리지 않아요. 답변을 받고 싶다면 로그인한 뒤 제보해 주세요.")}</p>
      <div className="eng-row"><button className="eng-btn primary" onClick={done}>{tr("제안 및 건의로 돌아가기")}</button></div>
    </section>
  );
  return (
    <section className="eng sg">
      <h1>{tr("로그인 없이 버그 제보")}</h1>
      <form className="eng-form sg-form" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try { setSent((await api<{ id: string }>(server, "/api/bug-reports", { body: { ...f, ...(repro ? { repro } : {}) } })).id); } catch (err) { setError((err as AccountError).message); } finally { setBusy(false); }
      }}>
        <div className="sg-fields">
          <p className="eng-note">{tr("비공개로 접수돼 운영진만 볼 수 있어요. 이름·이메일·연락처는 받지 않으니 적지 말아 주세요. 접수된 제보는 180일 뒤 자동으로 지워져요.")}</p>
          <label>{tr("제목")}<input required minLength={4} maxLength={80} value={f.title} placeholder={tr("예: AI 대전에서 굴리기 버튼이 눌리지 않아요")} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <label>{tr("내용")}<textarea required minLength={10} maxLength={2000} rows={7} value={f.body} placeholder={tr("어떤 순서로 하다가 문제가 생겼는지 적어 주세요.")} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
          <p className="eng-muted">{tr("글자만 저장돼요. 하루 3건까지 보낼 수 있어요. 스크린샷 첨부는 준비 중이에요.")}</p>
        </div>
        <ReproBox onChange={setRepro} />
        {error && <p className="eng-error sg-wide" role="alert">{error}</p>}
        <div className="eng-row sg-wide"><button type="button" className="eng-btn" onClick={done}>{tr("취소")}</button><button className="eng-btn primary" disabled={busy}>{tr("제보 보내기")}</button></div>
      </form>
    </section>
  );
}
