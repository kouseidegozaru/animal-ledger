# GA4 計測

`NEXT_PUBLIC_GA_MEASUREMENT_ID`（`G-XXXXXXX`）が設定された**本番ビルドでのみ** gtag.js を読み込みます（`src/components/GoogleAnalytics.tsx`、`afterInteractive`）。未設定・開発環境では何も読み込まず、`trackEvent` も何もしません。

イベントは `src/lib/analytics.ts` の `trackEvent(name, params?)` で送信します。**個人情報（氏名・メール・動物名・事業所名・ID など）はパラメータに入れません**（値は固定の分類ラベルのみ）。

## イベント一覧と発火箇所

| イベント | 発火タイミング | パラメータ | 発火箇所 |
|---|---|---|---|
| `sign_up` | 新規登録フォームの送信時（サーバ側の検証結果に関わらず送信操作で発火） | `method=email` | `src/app/(auth)/signup/page.tsx`（`TrackedForm`） |
| `business_setup` | 事業所設定の保存成功後に `/settings` へ戻った時（1回のみ。URLの `saved`/`new` は発火後に除去） | `is_new`（初回登録か） | `src/app/(app)/settings/page.tsx`（`TrackOnMount`）。`saveBusiness` が `?saved=1[&new=1]` で戻す |
| `record_created` | 各作成フォームの送信時（編集フォームでは発火しない） | `record_type` = `animal` / `care_record` / `daily_log` / `breeding` | `AnimalForm.tsx`, `CareForm.tsx`, `daily-logs/page.tsx`, `breeding/page.tsx` |
| `report_submitted` | 定期報告の提出確認フォームの送信時（承認ゲートの結果に関わらず送信操作で発火） | なし | `src/app/(app)/reports/confirm/page.tsx` |
| `cta_click` | LP の登録CTAのクリック時 | `location` = `lp_header` / `lp_hero` / `lp_price` | `src/app/page.tsx`（`TrackedLink`） |
| `begin_registration` | 同上（`cta_click` と同時に発火） | `location`（同上） | 同上 |

注意:
- フォーム系は「送信操作」時点で発火します。サーバ側で下書きになった・拒否された場合（閲覧のみ状態など）も数えられます。保存成功ベースにしたい場合は `business_setup` と同様に、リダイレクト先の `TrackOnMount` へ移してください。
- CSV取込（`/import`）は `record_created` の対象外です。
- 実装の仕組み: フォームは Server Action をそのまま `action` に渡す小さなクライアントラッパー `TrackedForm`（`src/components/Tracked.tsx`）で包み、`onSubmit` で発火します。
