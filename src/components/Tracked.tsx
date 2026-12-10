"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { trackEvent, type EventParams } from "@/lib/analytics";

export interface TrackSpec { name: string; params?: EventParams }

/** Server Action のフォームを壊さず、送信時に GA イベントを発火する薄いラッパー（action はそのまま渡す） */
export function TrackedForm({
  track, children, ...props
}: { track?: TrackSpec | TrackSpec[] } & React.ComponentProps<"form">) {
  return (
    <form
      {...props}
      onSubmit={(e) => {
        props.onSubmit?.(e);
        if (track) for (const t of Array.isArray(track) ? track : [track]) trackEvent(t.name, t.params);
      }}
    >
      {children}
    </form>
  );
}

/** クリック時に GA イベントを発火するリンク */
export function TrackedLink({
  track, children, ...props
}: { track: TrackSpec[] } & React.ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      onClick={(e) => {
        props.onClick?.(e);
        for (const t of track) trackEvent(t.name, t.params);
      }}
    >
      {children}
    </Link>
  );
}

/** 表示された時点で一度だけ発火（保存成功後のリダイレクト先など）。再読み込みで重複しないよう、渡された query キーを URL から消す */
export function TrackOnMount({ track, stripParams = [] }: { track: TrackSpec; stripParams?: string[] }) {
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    trackEvent(track.name, track.params);
    if (stripParams.length) {
      const url = new URL(window.location.href);
      for (const k of stripParams) url.searchParams.delete(k);
      window.history.replaceState(window.history.state, "", url.pathname + url.search);
    }
  }, [track, stripParams]);
  return null;
}
