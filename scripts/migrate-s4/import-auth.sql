-- どうぶつ台帳 S4: auth.users（旧）→ Better Auth の user / account（新）
-- 前提: _migration.auth_users に旧 auth.users の必要列が入っていること（migrate.sh import-auth が \copy で投入）。
-- 方針（phase1/auth-proto.md で検証済みの方式）:
--  * user.id = auth.users.id（UUID を変えない。業務テーブルの owner_id / user_id / actor_id がそのまま使える）
--  * email は小文字化。emailVerified = (email_confirmed_at is not null)
--  * account: providerId='credential'、accountId = userId::text（ずれるとログインできない）、password = encrypted_password（加工しない）
--  * パスワードの無いユーザー・削除済み・BAN 中・匿名は user 行だけ作り、credential は作らない（ログイン不可のまま。ID 集合は一致させる）
-- 冪等ではない（2回流すと一意制約で失敗する）。やり直すときは user/account を空にしてから。

insert into public."user" ("id", "name", "email", "emailVerified", "image", "createdAt", "updatedAt")
select u.id,
       coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
                nullif(split_part(u.email, '@', 1), ''), u.id::text),
       coalesce(lower(btrim(u.email)), u.id::text || '@no-email.invalid'),
       u.email_confirmed_at is not null,
       nullif(u.raw_user_meta_data ->> 'avatar_url', ''),
       coalesce(u.created_at, now()),
       coalesce(u.updated_at, u.created_at, now())
  from _migration.auth_users u;

insert into public."account" ("accountId", "providerId", "userId", "password", "createdAt", "updatedAt")
select u.id::text, 'credential', u.id, u.encrypted_password,
       coalesce(u.created_at, now()), coalesce(u.updated_at, u.created_at, now())
  from _migration.auth_users u
 where coalesce(u.encrypted_password, '') <> ''
   and u.deleted_at is null
   and not coalesce(u.is_anonymous, false)
   and (u.banned_until is null or u.banned_until <= now());
