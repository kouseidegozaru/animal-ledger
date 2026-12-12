-- 旧 auth.users の事前分析（計画書 §3.4、付録A-7）。読み取りのみ。ハッシュ値・メールアドレスは出力しない。
-- 合格条件: non_bcrypt = 0、dup_lower_email = 0、other_identities = 0（0 でなければ取り込み方式を決めてから進む）
select count(*) as users,
       count(*) filter (where coalesce(encrypted_password, '') = '') as no_password,
       count(*) filter (where encrypted_password ~ '^\$2[aby]\$') as bcrypt,
       count(*) filter (where coalesce(encrypted_password, '') <> '' and encrypted_password !~ '^\$2[aby]\$') as non_bcrypt,
       count(*) filter (where email_confirmed_at is null) as unconfirmed,
       count(*) filter (where email is null) as no_email,
       count(*) filter (where deleted_at is not null) as deleted,
       count(*) filter (where banned_until is not null and banned_until > now()) as banned,
       count(*) filter (where is_anonymous) as anonymous,
       count(*) filter (where is_sso_user) as sso
  from auth.users;
select substring(encrypted_password from '^\$2[aby]\$\d\d\$') as prefix_cost, count(*) from auth.users group by 1 order by 1;
select count(*) as dup_lower_email from (select lower(email) from auth.users where email is not null group by 1 having count(*) > 1) d;
select provider, count(*) from auth.identities group by 1 order by 1;
select count(*) as other_identities from auth.identities where provider <> 'email';
