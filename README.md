# どうぶつ台帳（Animal Ledger）v0.1

第一種動物取扱業者（保管＝ペットホテル／トリミング／ペットシッター、販売、貸出し、展示、訓練、譲受飼養、ブリーダー）向けの、
**動物愛護管理法に基づく法定記録台帳** Web アプリです。予約システムとは競合せず、「法定台帳＋定期報告集計＋繁殖アラート＋立入出力」に特化しています。

> ⚠ **法令に関する注意**: 本サービスは記録・集計の支援ツールであり、**法的助言ではありません**。
> 保存年限（5年）、定期報告の期限（毎年5月30日）、犬の生涯出産回数の上限（6回）、交配年齢の警告などの数値・期限は、
> **最終確認を必ず自治体・環境省の最新案内で行ってください**。同じ注意書きは全画面のフッタにも表示されます。

製品仕様の正本は [`docs/product/spec.md`](docs/product/spec.md) です。

## 技術構成

- **Next.js 16**（App Router + TypeScript、サーバコンポーネント／サーバアクション中心）— Vercel にデプロイする想定
- **Supabase**（Postgres + Auth（メール）+ RLS）— `@supabase/supabase-js` / `@supabase/ssr`
- 移行先（インフラ移行 S4、環境変数 `APP_BACKEND=planetscale` で有効。既定は Supabase のまま）: **PlanetScale Postgres**（Hyperdrive 経由、`postgres`）+ **Better Auth**。
  データアクセスは [`src/lib/db/`](src/lib/db)（`types.ts` の境界に Supabase 実装と Postgres 実装）。Postgres 側は RLS の代わりにアプリ層で事業所スコープと権限を検査する。
  スキーマは [`db/planetscale/`](db/planetscale)、移行手順・照合は [`scripts/migrate-s4/`](scripts/migrate-s4/README.md)
- パッケージマネージャ: **pnpm**、テスト: **vitest**
- 業務ロジックは TypeScript のエージェント層 [`src/lib/agents/`](src/lib/agents)（下記）

## 起動方法

```bash
pnpm install
cp .env.example .env.local        # Supabase の値を設定（下記）
# Supabase の SQL エディタ等で supabase/migrations/0001_init.sql を適用
pnpm dev                          # http://localhost:3000
```

サンプルデータ（架空）を入れる場合:

```bash
# .env.local の値を環境に読み込んだ上で（Node 22.18+ / 24 が必要）
pnpm seed
```

`scripts/seed.mjs` は service role key でデモ用 Auth ユーザー＋事業所＋各台帳のサンプルを作成します（冪等）。
デモユーザーのパスワードは `SEED_DEMO_PASSWORD` で指定でき、未指定なら生成して一度だけ表示します。
`audit_logs` は追記専用のため、やり直す場合は新しいプロジェクト／ユーザーを使ってください。

その他のコマンド: `pnpm build` / `pnpm typecheck`（`tsc --noEmit`）/ `pnpm test`（vitest）

### 環境変数

| 名前 | 用途 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase プロジェクト URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key（ブラウザに出てよい鍵。権限は RLS で制限） |
| `SUPABASE_SERVICE_ROLE_KEY` | **サーバ専用**。シードスクリプトのみで使用（アプリ本体は使わない）。コミット・公開しない |
| `NEXT_PUBLIC_SITE_URL`（任意） | 確認メールのリンク先。未設定なら request の origin |
| `SEED_DEMO_EMAIL` / `SEED_DEMO_PASSWORD`（任意） | シードのデモユーザー |
| `APP_BACKEND`（任意） | `supabase`（既定）/ `planetscale`。DB と認証をまとめて切り替える。実行時に読むので再ビルド不要 |
| `DATABASE_URL` / `BETTER_AUTH_SECRET` / `BETTER_AUTH_URL` / `RESEND_API_KEY` / `MAIL_FROM` | `APP_BACKEND=planetscale` のときだけ使用（Workers では DB は Hyperdrive バインディング `HYPERDRIVE`）。`.env.example` 参照 |

ビルド時に Supabase へは接続しません。ダミー値（または未設定）でも `pnpm build` と型チェックが通ります。
`.env.local` 等の実値はコミットしません（`.gitignore` 済み）。

Supabase Auth の「確認メール」を有効にしている場合、Redirect URLs に `<サイトURL>/auth/callback` を追加してください。

## 画面一覧

| パス | 内容 |
|---|---|
| `/login` `/signup` | Supabase Auth（メール）。未ログインは全画面から `/login` へ（`src/proxy.ts`。Next.js 16 で middleware が proxy に改名） |
| `/` | ダッシュボード: 今日の日次記録の有無、繁殖警告、定期報告期限（5/30）までの日数、下書き件数、最近の記録 |
| `/settings` | 事業所設定（事業所名、登録番号、都道府県、業種、動物取扱責任者） |
| `/animals` | 個体台帳（一覧・登録・編集） |
| `/care-records` | 取引・保管記録（一覧・登録・編集、保存期限＝記録日+5年を自動付与） |
| `/daily-logs` | 日次記録（清掃・消毒・巡回確認） |
| `/breeding` | 繁殖台帳（母個体ごとの生涯出産回数、犬の上限6回・交配年齢・帝王切開の警告） |
| `/reports` | 定期報告集計（年度指定、区分×種の頭数・取引件数、CSV）。「提出済みにする」は `/reports/confirm` の確認画面（承認ゲート）を通す |
| `/inspection` | 立入出力（期間指定、全台帳 CSV 一括出力＋印刷用表示） |
| `/audit` | 監査ログ閲覧（ハッシュ連鎖の検証結果つき） |

## エージェント層（ecosystem-engineering の原則の移植）

`src/lib/agents/` に、1責任ずつのエージェントを置き、各ファイル冒頭に **Contract**（責任・入出力・してはいけないこと）を明記しています。

| エージェント | 責任 |
|---|---|
| `intake.ts` 受付 | 入力の正規化（全角→半角、日付、空→null）と下書きの作成。確定はしない |
| `validation.ts` 検証 | 必須項目・日付整合・保存年限(5年)。**検証を通らない記録は「下書き」止まりで、確定台帳・集計に混ざらない**（DB も CHECK 制約で保証） |
| `breeding-guard.ts` 繁殖ガード | 犬の生涯出産回数上限6回、交配年齢、帝王切開の証明書の警告。警告のみで保存は妨げない |
| `report.ts` 定期報告 | 年度集計・CSV・期限計算。**提出済み化は承認ゲート**（下記） |
| `audit.ts` 監査 | 作成・変更・確定を `audit_logs` に追記。`sha256(prev_hash + 本文)` のハッシュ連鎖 |

**承認ゲート**: 定期報告を「提出済み」にするには、`requestSubmission → grantApproval（確認画面のチェック＋表示した集計の digest が一致）→ finalizeSubmission`
を必ず通ります。承認なし・偽造した承認・承認後に集計が変わった場合は `ApprovalRequiredError` で拒否され、ストアは呼ばれません
（`src/lib/agents/report.test.ts`）。DB 側でも、`report_submissions` を `submitted` にできるのは SQL 関数 `submit_report_confirmed()` だけで、
RLS により直接の UPDATE/INSERT は `draft` のみ、`submitted` 後は変更不可です。

**所有権と RLS**（`supabase/migrations/0001_init.sql`）: 全テーブルで RLS 有効。`businesses.owner_id = auth.uid()` が所有者で、子テーブルは
`business_id` 経由で所有者のみ参照・追加・更新できます。台帳テーブルに DELETE ポリシーは無く（v0.1 では削除不可）、
`audit_logs` は SELECT/INSERT のみ＋トリガで UPDATE/DELETE/TRUNCATE を拒否、`(business_id, prev_hash)` の一意制約で連鎖は一本道です。

## ecosystem-engineering との関係

このリポジトリは [ecosystem-engineering](docs/ecosystem-engineering-readme.md) テンプレートから作成しました。
中核 Python パッケージ `ecosystem_engineering/`・設計書（`docs/ecosystem-engineering-design.md`）・既存テストは**変更せず参考実装として残しています**。
その設計原則（1エージェント1責任と Contract、所有権モデル、追記専用の監査、外部へ影響する行動の人間承認、失敗の既定は保守的）を、
TypeScript 側のエージェント層と Supabase（RLS・監査ログ・承認ゲート）に移植したものがこの製品です。

```bash
python3 -m unittest discover -s tests     # 既存 Python テスト（163件）
python3 -m ecosystem_engineering eval     # ゴールデンセット評価
```

## 今後（v0.1 の範囲外）

- **課金**（想定月額980円）の導入 — ユーザーの承認事項
- **マルチテナントの本格運用**（招待・権限管理、1ユーザー複数事業所など。v0.1 は 1ユーザー=1事業所）
- 記録の削除（承認ゲート付きの完全削除）、提出済み報告の取り消し、日次記録・繁殖記録の編集画面
- 自治体様式での報告書出力、定期バックアップ機能
