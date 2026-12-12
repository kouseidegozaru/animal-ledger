// Better Auth の応答の Set-Cookie を Next.js の cookies() に写す（Server Action から認証エンドポイントを呼ぶため）。

export interface CookieOptions {
  path?: string;
  domain?: string;
  maxAge?: number;
  expires?: Date;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none";
}
export interface CookieWriter {
  set(name: string, value: string, options?: CookieOptions): unknown;
}

export interface ParsedCookie {
  name: string;
  value: string;
  options: CookieOptions;
}

export function parseSetCookie(header: string): ParsedCookie | null {
  const [pair, ...attrs] = header.split(";");
  const eq = pair.indexOf("=");
  if (eq <= 0) return null;
  const name = pair.slice(0, eq).trim();
  let value = pair.slice(eq + 1).trim();
  try {
    value = decodeURIComponent(value);
  } catch {
    // そのまま使う
  }
  const options: CookieOptions = {};
  for (const a of attrs) {
    const i = a.indexOf("=");
    const k = (i < 0 ? a : a.slice(0, i)).trim().toLowerCase();
    const v = i < 0 ? "" : a.slice(i + 1).trim();
    if (k === "path") options.path = v;
    else if (k === "domain") options.domain = v;
    else if (k === "max-age" && /^-?\d+$/.test(v)) options.maxAge = Number(v);
    else if (k === "expires") {
      const d = new Date(v);
      if (!Number.isNaN(d.getTime())) options.expires = d;
    } else if (k === "httponly") options.httpOnly = true;
    else if (k === "secure") options.secure = true;
    else if (k === "samesite") {
      const s = v.toLowerCase();
      if (s === "lax" || s === "strict" || s === "none") options.sameSite = s;
    }
  }
  return { name, value, options };
}

export function applySetCookieHeaders(headers: string[], jar: CookieWriter): void {
  for (const h of headers) {
    const c = parseSetCookie(h);
    if (c) jar.set(c.name, c.value, c.options);
  }
}
