"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export interface LpTab {
  id: string;
  label: string;
  title: ReactNode;
  body: ReactNode;
  visual: ReactNode;
}

/**
 * LP「できること」の3タブ（記録する／集計する／出力する）。
 * WAI-ARIA の tabs パターン（矢印キー・Home/End）。自動再生はしない（操作でのみ切り替わる）。
 * JS 無効時も先頭のパネルは表示される。
 */
export function LpTabs({ tabs }: { tabs: LpTab[] }) {
  const [active, setActive] = useState(0);
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const move = (to: number) => {
    const i = (to + tabs.length) % tabs.length;
    setActive(i);
    refs.current[i]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key === "ArrowRight") { e.preventDefault(); move(i + 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); move(i - 1); }
    else if (e.key === "Home") { e.preventDefault(); move(0); }
    else if (e.key === "End") { e.preventDefault(); move(tabs.length - 1); }
  };

  return (
    <div className="ld-tabs">
      <div role="tablist" aria-label="機能の切り替え" className="ld-tablist">
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => { refs.current[i] = el; }}
            role="tab"
            type="button"
            id={`${base}-tab-${t.id}`}
            aria-selected={i === active}
            aria-controls={`${base}-panel-${t.id}`}
            tabIndex={i === active ? 0 : -1}
            className="ld-tab"
            onClick={() => setActive(i)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t, i) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`${base}-panel-${t.id}`}
          aria-labelledby={`${base}-tab-${t.id}`}
          hidden={i !== active}
          className="ld-tabpanel"
        >
          <div className="ld-tabtext">
            <h3>{t.title}</h3>
            {t.body}
          </div>
          <div className="ld-tabvisual">
            <div className="ld-browser">
              <div className="ld-browser-bar" aria-hidden="true">
                <span className="ld-browser-dots"><i /><i /><i /></span>
                <span className="ld-browser-url">animal-ledger.app</span>
              </div>
              {t.visual}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
