import Link from "next/link";
import type { Issue, RecordStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";
import type { BreedingWarning } from "@/lib/agents/breeding-guard";

export function PageHeader({ title, desc, children }: { title: string; desc?: string; children?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {desc && <p>{desc}</p>}
      </div>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}

export function StatusBadge({ status }: { status: RecordStatus }) {
  return <span className={`badge ${status === "confirmed" ? "ok" : "warn"}`}>{STATUS_LABEL[status]}</span>;
}

export function IssueList({ issues }: { issues: Issue[] | null | undefined }) {
  if (!issues || issues.length === 0) return null;
  return (
    <ul className="issues">
      {issues.map((i, k) => (
        <li key={k} className={i.severity}>
          {i.severity === "error" ? "⚠ " : "△ "}
          {i.message}
        </li>
      ))}
    </ul>
  );
}

export function WarningList({ warnings }: { warnings: BreedingWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <ul className="issues">
      {warnings.map((w, k) => (
        <li key={k} className={w.level === "error" ? "error" : w.level === "warning" ? "warning" : "info"}>
          {w.level === "error" ? "⛔ " : w.level === "warning" ? "⚠ " : "ℹ "}
          {w.message}
        </li>
      ))}
    </ul>
  );
}

/** 保存結果のお知らせ（?saved=draft|confirmed） */
export function SavedNotice({ saved, error }: { saved?: string; error?: string }) {
  if (error) return <div className="notice danger">{error}</div>;
  if (saved === "confirmed") return <div className="notice ok">保存しました（確定）。</div>;
  if (saved === "draft") {
    return (
      <div className="notice warn">
        必須項目が足りないか、入力形式が正しくないため、<strong>下書き</strong>として保存しました。下書きは、確定した台帳や定期報告の集計には含まれません。一覧から編集して、不足している項目を入力してください。
      </div>
    );
  }
  return null;
}

export function Field({
  label, name, required, wide, children,
}: { label: string; name: string; required?: boolean; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`field${wide ? " wide" : ""}`}>
      <label htmlFor={name}>
        {label}
        {required && <span className="req"> *</span>}
      </label>
      {children}
    </div>
  );
}

export function Select({
  name, options, defaultValue, blank = "選択してください",
}: { name: string; options: { value: string; label: string }[]; defaultValue?: string | null; blank?: string | null }) {
  return (
    <select id={name} name={name} defaultValue={defaultValue ?? ""}>
      {blank !== null && <option value="">{blank}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

export function LinkButton({ href, children, secondary }: { href: string; children: React.ReactNode; secondary?: boolean }) {
  return (
    <Link href={href} className={`btn${secondary ? " secondary" : ""}`}>
      {children}
    </Link>
  );
}

export function fmt(v: string | number | null | undefined): string {
  return v === null || v === undefined || v === "" ? "—" : String(v);
}
