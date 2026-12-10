import { requireUser } from "@/lib/ledger/context";
import { BUSINESS_TYPES, BUSINESS_TYPE_LABEL } from "@/lib/types";
import { Field, PageHeader } from "@/components/ui";
import { can, ROLE_LABEL, type Role } from "@/lib/permissions";
import CopyButton from "@/components/CopyButton";
import { TrackOnMount } from "@/components/Tracked";
import { saveBusiness } from "./actions";
import { inviteMember, removeMember, revokeInvite } from "./member-actions";

interface MemberRow { id: string; user_id: string; role: Role; invited_email: string | null; created_at: string }
interface InviteRow { id: string; email: string; role: Role; token: string; expires_at: string }

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; new?: string; error?: string; setup?: string; invited?: string; revoked?: string; removed?: string }> }) {
  const { business, role, supabase, user } = await requireUser();
  const canEdit = !business || can(role, "business:update");
  const isOwner = !!business && can(role, "members:manage");
  const sp = await searchParams;
  let members: MemberRow[] = [];
  let invites: InviteRow[] = [];
  if (business && isOwner) {
    const [m, i] = await Promise.all([
      supabase.from("business_members").select("id,user_id,role,invited_email,created_at").eq("business_id", business.id).order("created_at"),
      supabase.from("business_invites").select("id,email,role,token,expires_at").eq("business_id", business.id).eq("status", "pending").gt("expires_at", new Date().toISOString()).order("created_at"),
    ]);
    members = (m.data as MemberRow[] | null) ?? [];
    invites = (i.data as InviteRow[] | null) ?? [];
  }
  return (
    <>
      <PageHeader title="事業所設定" desc="第一種動物取扱業の登録情報です。台帳や定期報告、立入検査用の出力に使われます。" />
      {!business && <div className="notice warn">はじめに事業所情報を登録してください。登録すると各台帳が使えるようになります。</div>}
      {sp.saved && <div className="notice ok">保存しました。</div>}
      {sp.saved && <TrackOnMount track={{ name: "business_setup", params: { is_new: sp.new === "1" } }} stripParams={["saved", "new"]} />}
      {sp.invited && <div className="notice ok">招待を作成しました。下の招待リンクを相手に送ってください。</div>}
      {sp.revoked && <div className="notice ok">招待を取り消しました。</div>}
      {sp.removed && <div className="notice ok">メンバーを削除しました。</div>}
      {business && !canEdit && <div className="notice warn">あなたはスタッフのため、事業所設定は閲覧のみです（変更できるのは責任者だけです）。</div>}
      {sp.error && <div className="notice danger">{sp.error}</div>}
      <form action={saveBusiness} className="card stack">
        <fieldset disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0, display: "contents" }}>
        <Field label="事業所名" name="name" required wide>
          <input id="name" name="name" type="text" defaultValue={business?.name ?? ""} required />
        </Field>
        <Field label="第一種動物取扱業 登録番号" name="registration_number">
          <input id="registration_number" name="registration_number" type="text" defaultValue={business?.registration_number ?? ""} />
        </Field>
        <Field label="都道府県" name="prefecture">
          <input id="prefecture" name="prefecture" type="text" defaultValue={business?.prefecture ?? ""} />
        </Field>
        <Field label="動物取扱責任者名" name="handler_name">
          <input id="handler_name" name="handler_name" type="text" defaultValue={business?.handler_name ?? ""} />
        </Field>
        <div className="field wide">
          <span className="lbl">業種（複数選択可）</span>
          <div className="checks">
            {BUSINESS_TYPES.map((t) => (
              <label key={t}>
                <input type="checkbox" name="business_types" value={t} defaultChecked={business?.business_types.includes(t)} />
                {BUSINESS_TYPE_LABEL[t]}
              </label>
            ))}
          </div>
        </div>
        {canEdit && (
          <div className="field wide">
            <button className="btn" type="submit">保存する</button>
          </div>
        )}
        </fieldset>
      </form>
      {business && isOwner && (
        <section className="card stack" aria-labelledby="members-h">
          <h2 id="members-h">メンバー</h2>
          <p className="muted">責任者（owner）はすべての操作ができます（事業所設定、定期報告を「提出済み」にする操作、メンバー管理を含みます）。スタッフ（staff）は、台帳の閲覧・作成・編集、立入検査用の出力、監査ログの閲覧ができます。</p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>メンバー</th><th>権限</th><th></th></tr></thead>
              <tbody>
                {members.map((m) => {
                  const registered = m.user_id === business.owner_id;
                  const me = m.user_id === user.id;
                  return (
                    <tr key={m.id}>
                      <td>{m.invited_email ?? (registered ? "登録者（責任者）" : "（メール未登録）")}{me && "（あなた）"}</td>
                      <td>{ROLE_LABEL[m.role]}</td>
                      <td>
                        {!registered && !me && (
                          <form action={removeMember}>
                            <input type="hidden" name="id" value={m.id} />
                            <button className="btn danger" type="submit">削除</button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <h3>招待</h3>
          <form action={inviteMember} className="actions">
            <input name="email" type="email" placeholder="招待するメールアドレス" required style={{ width: "auto", minWidth: "16rem" }} aria-label="招待するメールアドレス" />
            <select name="role" defaultValue="staff" style={{ width: "auto" }} aria-label="権限">
              <option value="staff">スタッフ</option>
              <option value="owner">責任者</option>
            </select>
            <button className="btn" type="submit">招待を作成</button>
          </form>
          {invites.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead><tr><th>招待先</th><th>権限</th><th>期限</th><th>招待リンク</th><th></th></tr></thead>
                <tbody>
                  {invites.map((i) => (
                    <tr key={i.id}>
                      <td>{i.email}</td>
                      <td>{ROLE_LABEL[i.role]}</td>
                      <td>{i.expires_at.slice(0, 10)}</td>
                      <td>
                        <code className="hash">/invite/{i.token}</code>{" "}
                        <CopyButton path={`/invite/${i.token}`} />
                      </td>
                      <td>
                        <form action={revokeInvite}>
                          <input type="hidden" name="id" value={i.id} />
                          <button className="btn secondary" type="submit">取消</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted">招待リンクを使えるのは、招待したメールアドレスでログインした本人だけです（7日間有効）。招待メールは自動では送られないので、リンクを直接お送りください。</p>
        </section>
      )}
    </>
  );
}
