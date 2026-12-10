-- 0002: 法令（環境省の基準）との整合
-- 出典: 環境省「第一種動物取扱業者の規制」https://www.env.go.jp/nature/dobutsu/aigo/1_law/trader.html
--       環境省「動物取扱業における犬猫の飼養管理基準の解釈と運用指針」、繁殖実施状況記録台帳 参考様式第10
alter table public.breeding_records
  add column vet_diagnosis_note text,                              -- 出産後の雌の状態・獣医師の診断結果
  add column age_exception_proof boolean not null default false;   -- 満7歳時点で生涯出産回数が規定未満（犬6回未満／猫10回未満）である証明の有無
