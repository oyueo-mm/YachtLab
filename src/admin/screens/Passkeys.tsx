import { useState } from "react";
import { adminPasskeyAdd, adminPasskeyRevoke, passkeySupported } from "../admin-client";
import { useLoad, withStepUp, type Ctx } from "../core";
import { Badge, Button, Callout, Card, ConfirmDialog, DataTable, ErrorState, Field, PageHeader, TextInput, useToast } from "../ui/components";
import { dateTime, relative } from "../ui/format";
import { useZone } from "../ui/prefs";

type Key = { id: string; name: string; alg: string; synced?: boolean; backedUp?: boolean; createdAt: number; lastUsed: number | null };

/**
 * D-353/354: this administrator's passkeys — list, add (another device), remove (never the last one).
 * Server rules unchanged: add/revoke need a fresh session AND a new step-up assertion; ADMIN-4 only asks for the
 * fresh session automatically when the server says it is stale (D-496).
 */
export function Passkeys({ ctx }: { ctx: Ctx }) {
  const zone = useZone();
  const toast = useToast();
  const { data, error, loading, reload } = useLoad<{ passkeys: Key[]; enrollOpen: boolean }>(ctx, "/api/admin/passkeys");
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState<Key | null>(null);
  const run = async (fn: () => Promise<unknown>, done: string) => {
    if (busy) return false;
    setMsg("");
    setBusy(true);
    try {
      await withStepUp(ctx, fn);
      toast({ tone: "ok", title: done });
      reload();
      return true;
    } catch (e) {
      setMsg((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const keys = data?.passkeys ?? null;
  return (
    <>
      <PageHeader title="내 패스키" description="관리자 세션은 Google 회원 로그인과 아래 패스키 중 하나로 확인해야 시작돼요. 분실에 대비해 다른 기기나 비밀번호 관리자에 두 번째 패스키를 등록해 두세요." />
      {keys && keys.length === 1 && <Callout tone="warn" title="패스키가 하나뿐이에요">이 기기를 잃어버리면 등록 코드로 다시 등록해야 해요. 다른 기기에 패스키를 하나 더 추가해 두세요.</Callout>}
      <Card title="등록된 패스키" description="추가·삭제할 때는 기존 패스키로 한 번 더 확인해요." pad={false}>
        {error ? <ErrorState message={error} onRetry={reload} compact /> : (
          <DataTable caption="등록된 패스키" loading={loading} rows={keys} rowKey={(k) => k.id}
            columns={[
              { key: "name", header: "이름", render: (k) => <b>{k.name}</b> },
              { key: "kind", header: "방식", render: (k) => <span className="ui-row"><code>{k.alg}</code>{k.synced ? <Badge tone="info">{k.backedUp ? "동기화됨" : "동기화 가능"}</Badge> : <Badge>이 기기 전용</Badge>}</span> },
              { key: "created", header: "등록", render: (k) => <span title={dateTime(k.createdAt, zone, true)}>{dateTime(k.createdAt, zone)}</span>, sort: (k) => k.createdAt },
              { key: "used", header: "마지막 사용", render: (k) => (k.lastUsed ? <span title={dateTime(k.lastUsed, zone, true)}>{relative(k.lastUsed)}</span> : "—"), sort: (k) => k.lastUsed },
              { key: "act", header: <span className="sr-only">작업</span>, align: "right", render: (k) => <Button size="sm" variant="ghost" disabled={busy || (keys?.length ?? 0) <= 1} title={(keys?.length ?? 0) <= 1 ? "마지막 패스키는 지울 수 없어요" : undefined} onClick={() => setRemove(k)}>삭제</Button> },
            ]} />
        )}
      </Card>
      <Card title="이 기기에 패스키 추가">
        <form className="ui-row" onSubmit={(e) => { e.preventDefault(); void run(() => adminPasskeyAdd(ctx.server, name || "관리자 기기"), "패스키를 추가했어요.").then((ok) => ok && setName("")); }}>
          <div className="ui-grow"><Field label="새 기기 이름" hint="예: 사무실 PC, 내 휴대폰"><TextInput value={name} maxLength={40} placeholder="예: 사무실 PC" onChange={(e) => setName(e.target.value)} /></Field></div>
          <Button type="submit" variant="primary" icon="plus" loading={busy} disabled={!passkeySupported()}>이 기기에 패스키 추가</Button>
        </form>
        {!passkeySupported() && <p className="ui-hint">이 브라우저는 패스키를 지원하지 않아요.</p>}
      </Card>
      {msg && <Callout tone="danger" title="완료하지 못했어요">{msg}</Callout>}
      <Callout tone="info" title="모든 패스키를 잃어버렸다면">운영자가 Cloudflare 시크릿 ADMIN_PASSKEY_ENROLL에 새 값을 넣고, 로그인 화면의 등록 양식으로 새 기기를 등록하면 이전 패스키는 모두 폐기돼요.</Callout>
      <ConfirmDialog open={!!remove} onClose={() => setRemove(null)} title="패스키 삭제" tone="danger" confirmLabel="삭제" busy={busy}
        body={<p>“{remove?.name}” 패스키를 삭제할까요? 삭제 전에 기존 패스키로 한 번 더 확인해요.</p>}
        onConfirm={() => { const k = remove!; setRemove(null); void run(() => adminPasskeyRevoke(ctx.server, k.id), "패스키를 삭제했어요."); }} />
    </>
  );
}
