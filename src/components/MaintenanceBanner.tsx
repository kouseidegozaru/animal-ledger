import { MAINTENANCE_MESSAGE, isMaintenanceReadOnly } from "@/lib/maintenance";

/** 読み取り専用モード（MAINTENANCE_READONLY）中の案内。動的に描画される画面（ログイン後の画面・ログイン/登録画面）に置く */
export function MaintenanceBanner() {
  if (!isMaintenanceReadOnly()) return null;
  return (
    <div className="notice warn no-print" role="status">
      {MAINTENANCE_MESSAGE}
    </div>
  );
}
