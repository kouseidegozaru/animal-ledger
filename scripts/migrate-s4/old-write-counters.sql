-- 書き込み停止の証跡（計画書 付録A-5）。封鎖後に2回（10分空けて）実行し、値が変わらないことを確認する。
select now() as at, sum(n_tup_ins + n_tup_upd + n_tup_del) as writes
  from pg_stat_user_tables where schemaname = 'public';
