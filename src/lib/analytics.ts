// GA4 イベント送信。window.gtag が無い（GA 未設定・開発環境・広告ブロック）場合は何もしない。
// 個人情報（氏名・メール・動物名・事業所名・ID など）をパラメータに入れないこと。値は固定の分類ラベルのみ。

export type EventParams = Record<string, string | number | boolean>;

declare global {
  interface Window {
    gtag?: (command: "event" | "config" | "js", name: string | Date, params?: EventParams) => void;
  }
}

export function trackEvent(name: string, params?: EventParams): void {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  try {
    window.gtag("event", name, params);
  } catch {
    // 計測の失敗でアプリを止めない
  }
}
