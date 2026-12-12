import { describe, expect, it } from "vitest";
import { hashPassword as scryptHash } from "better-auth/crypto";
import { hashPassword, isBcryptHash, verifyPassword } from "./password";

describe("パスワードの照合（Supabase の bcrypt を引き継ぐ）", () => {
  it("別実装の既知のベクタ（OpenBSD/crypt_blowfish のテストベクタ）を照合できる", async () => {
    // crypt_blowfish の公開テストベクタ: "U*U" / $2a$05$CCCCCCCCCCCCCCCCCCCCC.
    const h = "$2a$05$CCCCCCCCCCCCCCCCCCCCC.E5YPO9kmyuRGyh0XouQYb4YMJKvyOeW";
    expect(await verifyPassword({ hash: h, password: "U*U" })).toBe(true);
    expect(await verifyPassword({ hash: h, password: "U*V" })).toBe(false);
  });

  it("新しく保存するハッシュは $2a$10$（GoTrue と同じ形式）で、往復照合できる", async () => {
    const h = await hashPassword("日本語のパスワード🐾");
    expect(h).toMatch(/^\$2a\$10\$[./A-Za-z0-9]{53}$/);
    expect(await verifyPassword({ hash: h, password: "日本語のパスワード🐾" })).toBe(true);
    expect(await verifyPassword({ hash: h, password: "日本語のパスワード" })).toBe(false);
  });

  it("$2b$ / $2y$ も照合する。Better Auth 既定の scrypt も照合する。未知の形式・空は拒否", async () => {
    const a = await hashPassword("pw-12345");
    expect(await verifyPassword({ hash: a.replace(/^\$2a\$/, "$2b$"), password: "pw-12345" })).toBe(true);
    expect(await verifyPassword({ hash: a.replace(/^\$2a\$/, "$2y$"), password: "pw-12345" })).toBe(true);
    const s = await scryptHash("pw-12345");
    expect(isBcryptHash(s)).toBe(false);
    expect(await verifyPassword({ hash: s, password: "pw-12345" })).toBe(true);
    expect(await verifyPassword({ hash: "$argon2id$v=19$m=65536,t=3,p=4$xxx$yyy", password: "pw-12345" })).toBe(false);
    expect(await verifyPassword({ hash: "", password: "" })).toBe(false);
  });
});
