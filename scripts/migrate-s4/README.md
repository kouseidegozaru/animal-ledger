# どうぶつ台帳 S4: DB＋認証の移行（Supabase → PlanetScale Postgres + Better Auth）

計画書 `plan-detailed.md` §3.3・§6.1・§6.4・§7.4 の手順を、このディレクトリのスクリプトで実行する。
**ここにあるスクリプトはリハーサル以外で実行していない。** 本番での実行はユーザーの go の後。

## 構成

| ファイル | 実行先 | 内容 |
|---|---|---|
| `00-roles.sql.template` | 新（管理ロール） | `al_owner` / `al_migrator` / `al_app`、`timezone=UTC`、`statement_timeout`。パスワードは `\password` で対話設定 |
| `../../db/planetscale/01-schema.sql` | 新 | pre-data（テーブル・関数・Better Auth の表）。RLS・`auth.uid()` は使わない |
| `../../db/planetscale/02-post-data.sql` | 新 | 一意制約・外部キー（`auth.users` → `public."user"`）・索引・トリガ（不変ガード含む） |
| `../../db/planetscale/03-grants.sql` | 新 | `al_app` の権限（DML のみ。監査ログは SELECT/INSERT のみ） |
| `old-auth-preflight.sql` | 旧（読み取り） | `auth.users` の集計（ハッシュ値は出さない）。bcrypt 以外・重複メール・email 以外の identity が 0 であること |
| `old-fence.sql` / `old-unfence.sql` | 旧 | 封鎖（業務10表に `zz_migration_fence`、anon/authenticated の書き込み権限剥奪。ACL を保存）／解除（ACL から復元） |
| `old-write-counters.sql` | 旧（読み取り） | 書き込み停止の証跡（A-5） |
| `stage-auth.sql` / `import-auth.sql` | 新 | `auth.users` → `user` / `account`（UUID 維持、bcrypt 無加工、`accountId = userId`） |
| `verify-lib.ts` / `verify.mjs` | 両方（読み取り専用トランザクション） | 照合: 列・行数・内容ダイジェスト（10表）、認証（件数・ID 集合・パスワードハッシュ・確認済み・メール）、監査ログ連鎖の全件再計算、提出済み報告、確定件数、保存期限の分布、孤児、採番位置、封鎖トリガの非持ち込み。結果の digest で2者照合 |
| `new-changelog.sql` / `new-changelog-remove.sql` | 新 | R4 用の変更記録トリガ（業務10表 + user/account）の設置／撤去 |
| `replay-lib.ts` / `replay.mjs` | 新→旧 | R4: 変更記録を旧へ再生（1トランザクション、`--dry-run` あり） |
| `migrate.sh` | — | 上記を step ごとに実行。状態を変える step は `CONFIRM=yes` 必須 |

これらはすべて `src/lib/db/migration.test.ts`（PGlite 上の旧＝Supabase 相当 / 新＝PlanetScale 相当）でリハーサル済み:
封鎖 → COPY（pg_dump と同じ列指定）→ 認証取り込み → post-data → 照合が全項目緑、改ざんを赤で検出、
書き込み再開後の R4 再生 → 照合が全項目緑、封鎖解除で権限が元に戻る。

## 前提（S4 の前に済ませること）

1. **S0 の読み取り専用モード（`MAINTENANCE_READONLY`）が本番に入っていること。** 実装済み（`src/lib/maintenance.ts`、2026-12-12）。
   Worker の vars に `MAINTENANCE_READONLY=1` を足してデプロイするとオン、外してデプロイするとオフ。無いまま凍結すると、層3（DB 封鎖）だけで書き込みを止めることになり、利用者には保存時のエラー画面が出る。
   凍結中の Stripe Webhook は 503（Stripe が最大3日間再送する）。解除後に届いた分が反映される。
2. Resend にどうぶつ台帳のドメインを登録（DKIM/SPF/DMARC）し、確認・再設定メールが届くこと（S0）。
3. 新DB: `00-roles.sql.template` を実行、`al_app` / `al_migrator` のパスワード設定。
4. Hyperdrive 設定を作成（**キャッシュ無効**、接続ユーザー `al_app`）:
   `wrangler hyperdrive create animal-ledger-ps --connection-string="postgres://al_app.<branch id>:…@…/animal_ledger" --caching-disabled --origin-connection-limit=5`
   （PlanetScale のログイン名は `<role>.<branch id>`。クラスタの max_connections は 25 で、2026-12-12 時点で管理系を含め16接続が使用中）
5. `wrangler.jsonc` に Hyperdrive バインディングを追加し、**`APP_BACKEND` は未設定のまま**デプロイ（挙動は変わらない。単独で戻せる1段階）:
   ```jsonc
   "hyperdrive": [{ "binding": "HYPERDRIVE", "id": "<作成した ID>" }]
   ```
6. Worker の secret / var: `BETTER_AUTH_SECRET`（secret、32文字以上）、`RESEND_API_KEY`（secret）、`MAIL_FROM`、`BETTER_AUTH_URL=https://animal-ledger.app`。
7. Cloudflare の WAF レート制限: `POST /login`、`/api/auth/*`（Better Auth のレート制限に加えて。総当たりは CPU 消費になる）。
8. 作業端末: psql / pg_dump / pg_restore 17 以上、Node 24（`pnpm install` 済みのこのリポジトリ）。

## 当日の流れ（計画書 §6.1 の時刻表に対応）

```bash
export OLD_DATABASE_URL=…   # Supabase の postgres ロール。直接接続 db.<ref> は IPv6 のみで Actions から届かないため、セッションモードのプーラー（aws-1-ap-northeast-1.pooler.supabase.com:5432、ユーザー postgres.<ref>）
export NEW_DATABASE_URL=…   # PlanetScale の直接接続（al_migrator）
export WORKDIR=$(mktemp -d) # パスワードハッシュを含むファイルを置く。終わったら削除
S=scripts/migrate-s4/migrate.sh

$S preflight                       # T-60分: 読み取りのみ。新DBが空、bcrypt 以外が 0
# T0: MAINTENANCE_READONLY=1（S0）で凍結
CONFIRM=yes $S fence               # T+5分: 旧DB封鎖
$S counters; sleep 600; $S counters  # 書き込みカウンタが変わらないこと
$S dump                            # T+15分
CONFIRM=yes $S restore             # T+20分
CONFIRM=yes $S import-auth         # T+30分
CONFIRM=yes $S post-data           # 外部キー検証（孤児があればここで失敗 → R2）
$S verify                          # T+35分: ALL GREEN。別セッション（Claude Code）でも実行し digest 一致
CONFIRM=yes $S changelog           # T+45分: R4 の備え
# T+50分: workers.dev（APP_BACKEND=planetscale の版）で内部スモーク（§6.4 のスモーク項目）
# T+60分: 本番 Worker の APP_BACKEND=planetscale にしてデプロイ（経路切替）→ 外部スモーク
# T+75分: ユーザーの go → 読み取り専用を解除（書き込み再開。時刻を記録）
```

切替は「`APP_BACKEND=planetscale` を設定してデプロイ」だけ（再ビルド不要）。Worker のバージョン単位で戻せる。

**デプロイのたびに Hyperdrive のローカル用ダミー接続文字列を付ける。** `wrangler.jsonc` に Hyperdrive バインディングが入ってからは、
`npx @opennextjs/cloudflare deploy` がアップロード前にローカル用の Platform Proxy を起動し、
`CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` が無いと `UserError` で止まる（本番には何もデプロイされない）。
凍結（`MAINTENANCE_READONLY=1`）・切替（`APP_BACKEND=planetscale`）・解除のデプロイと、R1/R3 の戻しのデプロイすべてで次を付ける。
値はローカル専用のダミーで、本番の Hyperdrive の接続先には影響しない。

```bash
CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE=postgres://local:local@127.0.0.1:5432/local \
  npx @opennextjs/cloudflare deploy
```

**実行場所**: 作業端末に psql が無い場合は、verify-repo（`kouseidegozaru/infra-migration-verify`）の `s4-prod-migrate` ワークフローで実行する。
入力 `steps` にカンマ区切りで step を並べ（例: `preflight`、`dump,restore,import-auth,post-data`）、状態を変える step を含むときは `confirm` に `yes` を入れる。
dump の成果物はランナーの一時領域にしか無いため、`restore` / `import-auth` は同じ実行内で `dump` の後に置く。

## 戻し方

| 地点 | 手順 |
|---|---|
| R2（凍結中・切替前） | `CONFIRM=yes $S unfence` → 読み取り専用を解除 |
| R3（切替後・書き込み再開前） | `APP_BACKEND` を外して（または `supabase` にして）デプロイ、または直前の Worker バージョンへ `wrangler rollback` → R2 と同じ |
| R4（書き込み再開後・翌営業開始まで、ユーザー判断） | 新を読み取り専用に → `$S replay --dry-run` で件数確認 → 新規ユーザーがいれば旧 Supabase に同じ UUID で作成（Admin API。[未検証]）→ `CONFIRM=yes $S replay` → `$S verify` が ALL GREEN → `APP_BACKEND` を外してデプロイ → `CONFIRM=yes $S unfence` |
| 翌営業開始後 | fix-forward。`CONFIRM=yes $S changelog-remove` |

注意:
- 新側でのパスワード変更・再設定は bcrypt（`$2a$10$`）で保存されるため、R4 の再生で `auth.users.encrypted_password` に書き戻せる。
- 切替でセッションは引き継げない（全員が一度ログアウト）。パスワードは同じ。旧 Supabase の確認リンク（`/auth/callback`）で来た人には「ログインすると確認メールを再送する」案内を出す。
- `WORKDIR` の `auth_users.csv` と dump はパスワードハッシュ・個人情報を含む。作業後に削除し、ログに中身を出さない。
