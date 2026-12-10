// OGP 画像（SNS・チャットでリンクを貼ったときのカード）。日本語を描くため、使う文字だけに絞った
// Noto Sans JP Bold のサブセット（assets/fonts/）を読み込む。文言を変えたらサブセットも作り直すこと。
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "どうぶつ台帳 — 第一種動物取扱業者のための法定台帳";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  const font = await readFile(join(process.cwd(), "assets/fonts/NotoSansJP-Bold-og-subset.otf"));
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center",
          padding: "0 96px", background: "#2f7d5b", color: "#ffffff", fontFamily: "NotoSansJP",
        }}
      >
        <div style={{ fontSize: 112, fontWeight: 700, display: "flex" }}>どうぶつ台帳</div>
        <div style={{ marginTop: 24, fontSize: 48, display: "flex" }}>第一種動物取扱業者のための法定台帳</div>
        <div style={{ marginTop: 16, fontSize: 32, color: "#e4f2ea", display: "flex" }}>記録・5年保存・立入検査対応・定期報告の自動集計</div>
        <div style={{ marginTop: 56, fontSize: 28, color: "#e4f2ea", display: "flex" }}>animal-ledger.app</div>
      </div>
    ),
    { ...size, fonts: [{ name: "NotoSansJP", data: font, weight: 700, style: "normal" }] },
  );
}
