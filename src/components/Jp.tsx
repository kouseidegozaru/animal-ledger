import { Fragment } from "react";
import { jpParts } from "@/lib/jp-wrap";

/**
 * 日本語の文節改行。文節の切れ目に <wbr> を入れ、数字つきの固まりは nowrap にする。
 * 単語の途中で折り返さないよう、`.ld` は word-break: keep-all（auto-phrase 対応ブラウザではそちらを優先）。
 * `|` は手動の改行候補。
 */
export function J({ children }: { children: string }) {
  return (
    <>
      {jpParts(children).map((p, i) =>
        p.kind === "wbr" ? <wbr key={i} /> : p.kind === "nowrap" ? <span key={i} className="ld-nw">{p.text}</span> : <Fragment key={i}>{p.text}</Fragment>,
      )}
    </>
  );
}
