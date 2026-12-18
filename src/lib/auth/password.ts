// パスワードの照合・保存（Better Auth の emailAndPassword.password を差し替える）。
//  * 照合: 移行前の認証基盤（GoTrue）から取り込んだ bcrypt（$2a$/$2b$/$2y$）を bcryptjs で照合する。
//    bcrypt 以外（Better Auth 既定の scrypt "salt:key"）が入っていればそちらで照合する。
//  * 保存: 新しく設定されたパスワードも bcrypt（$2a$、cost 10）で保存する（計画書 §3.4。移行前の auth.users.encrypted_password と
//    同じ形式で、切り戻し R4 用に決めたもの）。保存形式の変更は既存ハッシュの扱いを含む別の判断になるため、ここでは変えない。
import bcrypt from "bcryptjs";
import { verifyPassword as verifyScrypt } from "better-auth/crypto";

export const BCRYPT_COST = 10;
/** bcrypt は先頭 72 バイトしか使わない。GoTrue と同じ上限にそろえる */
export const MAX_PASSWORD_LENGTH = 72;

export const isBcryptHash = (h: unknown): h is string => typeof h === "string" && /^\$2[aby]\$\d{2}\$/.test(h);

export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(BCRYPT_COST);
  // GoTrue（Go の x/crypto/bcrypt）と同じ $2a$ 接頭辞にする（アルゴリズムは $2b$ と同一）
  return bcrypt.hash(password, salt.replace(/^\$2[aby]\$/, "$2a$"));
}

export async function verifyPassword({ hash, password }: { hash: string; password: string }): Promise<boolean> {
  if (!hash) return false;
  if (isBcryptHash(hash)) return bcrypt.compare(password, hash);
  if (/^[0-9a-f]+:[0-9a-f]+$/i.test(hash)) return verifyScrypt({ hash, password });
  return false; // 未知の形式（argon2 等）は照合しない
}
