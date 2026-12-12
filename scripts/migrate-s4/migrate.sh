#!/usr/bin/env bash
# どうぶつ台帳 S4（DB + 認証）移行スクリプト。手順の詳細は README.md。
#   使い方: scripts/migrate-s4/migrate.sh <step>
#   step: preflight | fence | counters | dump | restore | import-auth | post-data | verify | changelog
#         | replay | unfence | changelog-remove
# 必須の環境変数:
#   OLD_DATABASE_URL … 旧 Supabase（postgres ロール、直接接続 or セッションモードのプーラー）
#   NEW_DATABASE_URL … 新 PlanetScale animal_ledger（al_migrator、直接接続。Hyperdrive は通さない）
#   WORKDIR          … dump と auth_users.csv の置き場所（パスワードハッシュを含む。権限 700 の一時ディレクトリにし、作業後に削除）
# 状態を変える step（fence / restore / import-auth / post-data / changelog / replay / unfence / changelog-remove）は CONFIRM=yes が無いと実行しない。
# クライアント: psql / pg_dump / pg_restore は 17 以上（PlanetScale は PG18）。
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
TABLES=(businesses animals care_records daily_logs breeding_records audit_logs report_submissions business_members business_invites subscriptions)
step="${1:-}"

need() { [[ -n "${!1:-}" ]] || { echo "環境変数 $1 が必要です" >&2; exit 2; }; }
confirm() { [[ "${CONFIRM:-}" == "yes" ]] || { echo "この step はDBを変更します。内容を確認のうえ CONFIRM=yes を付けて実行してください" >&2; exit 3; }; }
ts() { date -u +%Y-%m-%dT%H:%M:%SZ; }
log() { echo "[$(ts)] $*"; }
psql_old() { psql "$OLD_DATABASE_URL" -X -v ON_ERROR_STOP=1 "$@"; }
psql_new() { psql "$NEW_DATABASE_URL" -X -v ON_ERROR_STOP=1 "$@"; }

case "$step" in
  preflight)   # 読み取りのみ: 旧の件数・auth.users の分析（ハッシュ値は出さない）、新が空であること
    need OLD_DATABASE_URL; need NEW_DATABASE_URL
    log "旧: auth.users の事前分析"; psql_old -f "$HERE/old-auth-preflight.sql"
    log "旧: 業務テーブルの行数"
    for t in "${TABLES[@]}"; do psql_old -At -c "select '$t', count(*) from public.$t"; done
    log "新: public のテーブル数（0 であること）"; psql_new -At -c "select count(*) from pg_tables where schemaname = 'public'"
    ;;
  fence)       # T+5分: 旧DBの封鎖（層3）
    need OLD_DATABASE_URL; confirm
    log "旧DBを封鎖します"; psql_old -f "$HERE/old-fence.sql"
    ;;
  counters)    # 書き込み停止の証跡（A-5）。10分空けて2回実行し、writes が同じであること
    need OLD_DATABASE_URL
    psql_old -At -f "$HERE/old-write-counters.sql"
    ;;
  dump)        # 業務テーブルのデータ（-Fc、データのみ）と auth.users の必要列（CSV）を取得。旧DBは読むだけ
    need OLD_DATABASE_URL; need WORKDIR
    umask 077; mkdir -p "$WORKDIR"
    args=(); for t in "${TABLES[@]}"; do args+=(-t "public.$t"); done
    log "pg_dump 開始"
    pg_dump "$OLD_DATABASE_URL" -Fc --data-only --no-owner --no-privileges "${args[@]}" -f "$WORKDIR/public-data.dump"
    log "auth.users を CSV に書き出し（パスワードハッシュを含む。WORKDIR の外に出さない）"
    psql_old -c "\\copy (select id, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at, deleted_at, is_sso_user, is_anonymous, banned_until from auth.users order by id) to '$WORKDIR/auth_users.csv' with (format csv, header)"
    ls -l "$WORKDIR"
    pg_restore -l "$WORKDIR/public-data.dump" > "$WORKDIR/public-data.toc"
    log "目録: $(grep -c 'TABLE DATA' "$WORKDIR/public-data.toc") TABLE DATA / $(grep -c 'SEQUENCE SET' "$WORKDIR/public-data.toc" || true) SEQUENCE SET"
    ;;
  restore)     # 新DB: pre-data スキーマ → データ（1トランザクション）
    need NEW_DATABASE_URL; need WORKDIR; confirm
    log "01-schema.sql"; psql_new -1 -c "set role al_owner" -f "$ROOT/db/planetscale/01-schema.sql"
    log "pg_restore --data-only"
    pg_restore --data-only --no-owner --no-privileges --single-transaction --exit-on-error \
      --role=al_owner -d "$NEW_DATABASE_URL" "$WORKDIR/public-data.dump"
    for t in "${TABLES[@]}"; do psql_new -At -c "select '$t', count(*) from public.$t"; done
    ;;
  import-auth) # 新DB: auth.users → user / account（UUID 維持、bcrypt そのまま）
    need NEW_DATABASE_URL; need WORKDIR; confirm
    psql_new -1 -c "set role al_owner" -f "$HERE/stage-auth.sql" \
      -c "\\copy _migration.auth_users from '$WORKDIR/auth_users.csv' with (format csv, header)" \
      -f "$HERE/import-auth.sql" \
      -c "drop schema _migration cascade"
    psql_new -At -c "select 'user', count(*) from public.\"user\"" -c "select 'credential', count(*) from public.account where \"providerId\" = 'credential'"
    ;;
  post-data)   # 新DB: 一意制約・外部キー（孤児があればここで失敗）・索引・トリガ・権限・採番位置
    need NEW_DATABASE_URL; confirm
    psql_new -1 -c "set role al_owner" -f "$ROOT/db/planetscale/02-post-data.sql" -f "$ROOT/db/planetscale/03-grants.sql" \
      -c "select setval(pg_get_serial_sequence('public.audit_logs', 'id'), greatest(coalesce((select max(id) from public.audit_logs), 0), (select last_value from public.audit_logs_id_seq), 1), true)"
    ;;
  verify)      # 読み取りのみ: 照合（付録A + 業務不変条件）
    need OLD_DATABASE_URL; need NEW_DATABASE_URL
    (cd "$ROOT" && node scripts/migrate-s4/verify.mjs --json "${WORKDIR:-/tmp}/verify-$(date -u +%Y%m%dT%H%M%SZ).json")
    ;;
  changelog)   # 照合が緑になった後・書き込み再開前（T+45分）: 新DBに変更記録トリガ（R4 の備え。付録B-3）
    need NEW_DATABASE_URL; confirm
    psql_new -1 -c "set role al_owner" -f "$HERE/new-changelog.sql"
    ;;
  replay)      # R4（ユーザー判断後のみ）: 新の変更記録を旧へ再生。先に --dry-run で件数を確認する
    need OLD_DATABASE_URL; need NEW_DATABASE_URL
    (cd "$ROOT" && node scripts/migrate-s4/replay.mjs "${@:2}")
    ;;
  changelog-remove) # R4 の判断期限（翌営業開始）後: 変更記録トリガの撤去
    need NEW_DATABASE_URL; confirm
    psql_new -1 -c "set role al_owner" -f "$HERE/new-changelog-remove.sql"
    ;;
  unfence)     # ロールバック（R2/R3/R4）のときだけ: 旧DBの封鎖解除
    need OLD_DATABASE_URL; confirm
    psql_old -f "$HERE/old-unfence.sql"
    ;;
  *)
    sed -n '2,13p' "$0"; exit 2 ;;
esac
