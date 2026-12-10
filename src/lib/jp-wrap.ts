// 日本語の文節改行用ヘルパー（純関数・サーバ／クライアント両用）。
// 文節の切れ目の目安: 「ひらがな → 漢字／カタカナ／英数字」の境目と、句読点の直後。
// 数字つきの固まり（月額980円（税込）・30日間・5月30日・様式第11の2 など）は分断しない。

export type JpPart =
  | { kind: "text"; text: string }
  | { kind: "nowrap"; text: string }
  | { kind: "wbr" };

/** 分断したくない固まり（長いものを先に） */
const PROTECTED =
  /月額\d+円（税込）|様式第\d+の\d+|\d{4}年\d+月\d+日|\d+月\d+日|\d+日間無料|\d+日間|\d+年間|\d+年分|\d+年|\d+回|\d+件|\d+日|\d+円（税込）|\d+円|\d+行|\d+MB/g;

const HIRAGANA = /[ぁ-ゟ]/;
const BREAK_AFTER = /[、。，．！？]/;
const OPENERS = /[（「『]/;

/** 保護対象でない文字列に、文節の切れ目（wbr）を挿入する。`|` は手動の改行候補 */
function splitPhrases(s: string): JpPart[] {
  const out: JpPart[] = [];
  let buf = "";
  const flush = () => { if (buf) { out.push({ kind: "text", text: buf }); buf = ""; } };
  const chars = Array.from(s);
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c === "|") { flush(); out.push({ kind: "wbr" }); continue; }
    const prev = chars[i - 1];
    if (prev !== undefined && prev !== "|" && c !== "、" && c !== "。") {
      const afterPunct = BREAK_AFTER.test(prev);
      const hiraToOther = HIRAGANA.test(prev) && !HIRAGANA.test(c) && !BREAK_AFTER.test(c) && !/[\s）」』ー・／]/.test(c);
      const beforeOpen = OPENERS.test(c) && !OPENERS.test(prev);
      if ((afterPunct && !/[）」』]/.test(c) && !BREAK_AFTER.test(c)) || hiraToOther || beforeOpen) {
        flush();
        out.push({ kind: "wbr" });
      }
    }
    buf += c;
  }
  flush();
  return out;
}

export function jpParts(text: string): JpPart[] {
  const parts: JpPart[] = [];
  let last = 0;
  for (const m of text.matchAll(PROTECTED)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push(...splitPhrases(text.slice(last, idx)));
    // 保護された固まりの前後も、切れ目の候補にする（直前が文字のとき）
    if (idx > 0 && text[idx - 1] !== "|") parts.push({ kind: "wbr" });
    parts.push({ kind: "nowrap", text: m[0] });
    last = idx + m[0].length;
  }
  if (last < text.length) {
    const rest = text.slice(last);
    // 固まりの直後が句読点・助詞のときは切れ目を入れない（splitPhrases は先頭に wbr を出さない）
    parts.push(...splitPhrases(rest));
  }
  return parts;
}
