/**
 * D-451: `#admin` on the game site only points to the admin-only address. Nothing here talks to the admin
 * API or holds an admin session: the shared github.io origin cannot reach either (worker/src/admin/origin.ts).
 */
export default function AdminMoved({ server }: { server: string | null }) {
  const href = server && /^https?:\/\//.test(server) ? server.replace(/\/+$/, "") + "/admin/" : null;
  return (
    <section className="econ-page" aria-labelledby="admin-moved">
      <h1 id="admin-moved">관리자 화면</h1>
      <p>보안을 위해 관리자 화면은 게임 사이트와 분리된 전용 주소에서만 열려요. 그 주소에서 다시 로그인하고 관리자 패스키로 확인해야 해요.</p>
      {href ? <p><button type="button" className="btn" onClick={() => location.assign(href)}>관리자 전용 주소로 이동</button> <code>{href}</code></p> : <p>온라인 서버가 설정되지 않았어요.</p>}
    </section>
  );
}
